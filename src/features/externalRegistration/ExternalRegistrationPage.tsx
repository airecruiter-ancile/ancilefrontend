import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { ToastRegion } from '@/components/ToastRegion';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FormThankYouScreen } from '@/features/formBuilder/FormThankYouScreen';
import { WizardStepper } from '@/features/onboarding/WizardStepper';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';
import { generateId } from '@/lib/uuid';

import {
  useCreateExternalCustomerMutation,
  useGetExternalFormTemplatesByProductsQuery,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useSubmitExternalPlanMutation,
} from './api';
import { clearExternalDraft, readExternalDraft, writeExternalDraft } from './externalDraftStorage';
import { BillingCycleToBackend } from './schemas';
import { AddUserStep } from './steps/AddUserStep';
import { CompanyDetailsStep } from './steps/CompanyDetailsStep';
import { CompleteStep } from './steps/CompleteStep';
import { GuestPaymentStep } from './steps/GuestPaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';
import { SelectPackageStep } from './steps/SelectPackageStep';
import { BillingDetailsStep } from './steps/BillingDetailsStep';
import { EXTERNAL_STEPS, type ExternalDraft, type ExternalStepKey } from './types';

export default function ExternalRegistrationPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  // 2026-09-15 — deferred-until-payment-succeeds: Company/Package/Billing
  // stay pure draft state (no mutation fired), and the first real write is
  // createCustomer at Payment step success (see the 'payment' case below) —
  // not here at all anymore.
  const [createCustomer] = useCreateExternalCustomerMutation();
  const [submitPlan] = useSubmitExternalPlanMutation();
  const [recordPayment] = useRecordExternalPaymentMutation();
  const [submitForms] = useSubmitExternalFormsMutation();

  const [currentStep, setCurrentStep] = useState<ExternalStepKey>('company');
  const [draft, setDraft] = useState<ExternalDraft>({});
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [isComplete, setIsComplete] = useState(false);
  // The furthest step ever reached this session — NOT just "steps before
  // wherever `currentStep` happens to be right now". Only ever grows.
  // Needed because clicking a stepper circle to look back at an earlier,
  // now-locked step (Company/Package/Billing/Payment, post-payment) moves
  // `currentStep` itself backward — if `completedSteps` were derived from
  // `currentStep` alone (the original design, before locked/view-only steps
  // existed), every step from there forward — including Forms, the one step
  // that's still genuinely editable — would drop out of the clickable set,
  // leaving no way back to it (2026-09-22, found live: stuck on Company
  // step 1 post-payment with no working way forward).
  const [furthestStepIndex, setFurthestStepIndex] = useState(0);

  // 2026-09-15 — 'forms' now holds two sub-screens (what used to be its own
  // top-level 'users' step) so the outer wizard stays at exactly 5 steps
  // like the internal one. This never moves the outer stepper — only the
  // phase within the current step — so goBack() (which does move the outer
  // stepper) is only called from the pair's *first* phase. 'package' no
  // longer needs an equivalent: it's a single direct pick now, same as the
  // internal wizard's own PackageStep.tsx (no separate product-selection
  // screen at all — see SelectPackageStep.tsx).
  const [formsPhase, setFormsPhase] = useState<'form' | 'users'>('form');

  // Mirrors OnboardingWizardPage.tsx — independently subscribes to the same,
  // already-cached query ProductInfoStep uses internally so this page can
  // show a self-dismissing "thank you" overlay right after a successful
  // Forms submit, without touching ProductInfoStep's own props/transition
  // logic. The first selected product with a template governs it.
  const backendProductIds = draft.package?.backendProductIds ?? [];
  const { data: formTemplateResults } = useGetExternalFormTemplatesByProductsQuery(backendProductIds, {
    skip: backendProductIds.length === 0,
  });
  const winningThankYou = useMemo(() => {
    const winning = formTemplateResults?.find((r) => r.template)?.template;
    if (!winning?.thankYouEnabled) return null;
    return {
      heading: winning.thankYouHeading,
      message: winning.thankYouMessage,
      accentColor: winning.thankYouAccentColor,
    };
  }, [formTemplateResults]);
  const [thankYouOverlay, setThankYouOverlay] = useState<{
    heading?: string | null;
    message?: string | null;
    accentColor?: string | null;
  } | null>(null);

  // Pre-payment autosave (2026-09-21) — restores a same-browser snapshot on
  // mount (crash/tab-close/lost-connection recovery) since nothing here has
  // a backend row to resume from until payment succeeds below. Runs once;
  // any snapshot found is stale-capped inside readExternalDraft itself.
  const hasHydratedDraftRef = useRef(false);
  useEffect(() => {
    if (hasHydratedDraftRef.current) return;
    hasHydratedDraftRef.current = true;
    const stored = readExternalDraft();
    if (!stored) return;
    setDraft(stored.draft);
    setCurrentStep(stored.currentStep);
    setFurthestStepIndex((prev) =>
      Math.max(prev, EXTERNAL_STEPS.findIndex((s) => s.key === stored.currentStep)),
    );
    dispatch(toastPushed({ variant: 'info', message: 'Recovered your registration progress from this browser.' }));
  }, [dispatch]);

  // Debounced mirror of every draft/step change — stops once a real backend
  // row exists (customerId set at payment success below, which also clears
  // the snapshot directly) since from that point on there's server-side
  // state to fall back to instead.
  useEffect(() => {
    if (isComplete || customerId) return;
    const timeout = window.setTimeout(() => {
      writeExternalDraft(draft, currentStep);
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [draft, currentStep, isComplete, customerId]);

  const goToStep = useCallback((step: ExternalStepKey) => {
    setCurrentStep(step);
    setFurthestStepIndex((prev) => Math.max(prev, EXTERNAL_STEPS.findIndex((s) => s.key === step)));
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

  const goBack = useCallback(
    (from: ExternalStepKey) => {
      const idx = EXTERNAL_STEPS.findIndex((s) => s.key === from);
      if (idx > 0) goToStep(EXTERNAL_STEPS[idx - 1]!.key);
      // react-router's navigate (not window.location.href) — the router is
      // mounted with a basename (import.meta.env.BASE_URL, router.tsx) for
      // deployments reverse-proxied under a sub-path (e.g. /ancile_bm_dev/);
      // a raw '/login' href bypasses that basename and 404s there.
      else navigate('/login');
    },
    [goToStep, navigate],
  );

  const stepIndex = EXTERNAL_STEPS.findIndex((s) => s.key === currentStep);

  // "completed = already visited" (same reasoning WizardStepper's internal-
  // wizard caller uses), tracked against the session's high-water mark
  // rather than the currently-viewed step so looking back never strands you
  // — see furthestStepIndex's own comment above. Normal forward progress
  // (currently standing on the furthest step reached) keeps the original
  // "the step you're actively on shows its number, not a checkmark, and
  // isn't clickable" look — the furthest step only joins `completedSteps`
  // (and so becomes clickable / shows done) once you've navigated back
  // *before* it, which is exactly when something needs to stay reachable.
  const completedSteps = useMemo(() => {
    const upperBound = stepIndex < furthestStepIndex ? furthestStepIndex + 1 : furthestStepIndex;
    return EXTERNAL_STEPS.slice(0, upperBound).map((s) => s.key);
  }, [furthestStepIndex, stepIndex]);

  let body: React.ReactNode;

  if (isComplete) {
    body = <CompleteStep />;
  } else {
    switch (currentStep) {
      case 'company':
        // 2026-09-15 — deferred-until-payment-succeeds: no backend call here
        // anymore — Company/Package/Billing all stay pure local state until
        // the Payment step's card charge actually succeeds (see the
        // 'payment' case below, which is what creates this for real).
        body = (
          <CompanyDetailsStep
            initial={draft.company}
            readOnly={!!customerId}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, company: values }));
              goToStep('package');
            }}
            onBack={() => goBack('company')}
          />
        );
        break;

      // 2026-09-15 — picks a package directly, same as the internal
      // wizard's own PackageStep.tsx — no separate product-selection
      // screen; the picked package's own bundled products become the
      // registration's product list (see SelectPackageStep.tsx).
      case 'package':
        body = (
          <SelectPackageStep
            initial={draft.package}
            readOnly={!!customerId}
            onSubmit={(selection) => {
              setDraft((d) => ({ ...d, package: selection }));
              goToStep('billing');
            }}
            onBack={() => goBack('package')}
          />
        );
        break;

      case 'billing':
        // 2026-09-15 — local state only, same as Company above; no
        // submitPlan call until Payment succeeds.
        body = draft.package ? (
          <BillingDetailsStep
            initial={draft.billing}
            defaultBillingEmail={draft.company?.contactEmail}
            pkg={draft.package}
            readOnly={!!customerId}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              goToStep('payment');
            }}
            onBack={() => goBack('billing')}
          />
        ) : null;
        break;

      // 2026-09-15 — the deferred flow's actual commit point: a guest Stripe
      // Customer is charged with no DB row behind it yet (GuestPaymentStep),
      // and only once that charge succeeds do Company/Package/Billing all
      // get written for real, in one sequence — mirrors the internal
      // onboarding wizard's own Card-tab commit (onCommitCardPayment).
      case 'payment':
        // Once payment has succeeded, this step is locked like the three
        // before it — but GuestPaymentStep is a live Stripe Elements card
        // form, not a plain field set, so there's nothing sensible to show
        // "read-only" (and re-rendering it risks a second charge attempt).
        // A static notice plus Back is enough — the client already has the
        // real confirmation from when they first paid.
        body = customerId ? (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold">Payment completed</h2>
              <p className="text-sm text-muted-foreground">
                Your payment has already been processed and can&apos;t be changed here.
              </p>
            </div>
            <div className="flex justify-start pt-2">
              <Button type="button" variant="outline" onClick={() => goBack('payment')}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
            </div>
          </div>
        ) : draft.company && draft.package && draft.billing ? (
          <GuestPaymentStep
            company={draft.company}
            pkg={draft.package}
            onSubmit={async (stripeCustomerId, paymentMethodId) => {
              const company = draft.company!;
              const pkg = draft.package!;
              const billing = draft.billing!;
              try {
                const res = await createCustomer({
                  ...(company.companyMode === 'existing'
                    ? { companyId: company.companyId }
                    : { name: company.name }),
                  ...(company.clientName !== undefined && { clientName: company.clientName }),
                  ...(company.clientEmail !== undefined && { clientEmail: company.clientEmail }),
                  primaryContactName: company.contactName,
                  primaryEmail: company.contactEmail,
                  ...(company.contactPhone !== undefined && { phone: company.contactPhone }),
                  stripeCustomerId,
                }).unwrap();

                await submitPlan({
                  customerId: res.id,
                  planId: pkg.packageId,
                  billingCycle: BillingCycleToBackend[pkg.billingCycle],
                  billingEmail: billing.billingEmail,
                  ...(billing.notes !== undefined && { planNotes: billing.notes }),
                }).unwrap();

                await recordPayment({ customerId: res.id, paymentMethodId }).unwrap();

                // A real backend row now exists — the pre-payment local
                // snapshot's job is done, and leaving it around risks it
                // resurrecting on a later, unrelated /register visit.
                clearExternalDraft();
                setCustomerId(res.id);
                // The backend creates the primary ClientUser row atomically
                // with the customer (from this same contact info) — seed the
                // draft to match, so the Users step shows the primary as
                // already added instead of prompting to re-add the same
                // email (which would now 409 as a duplicate).
                setDraft((d) => ({
                  ...d,
                  users: [{ id: generateId(), fullName: company.contactName, email: company.contactEmail, isPrimary: true }],
                }));
                goToStep('forms');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to complete your registration. Please try again.');
                if (!isDuplicateConflict(parsed) && !isFieldValidationError(parsed)) {
                  dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                }
              }
            }}
            onBack={() => goBack('payment')}
          />
        ) : null;
        break;

      // 2026-09-15 — same collapse as 'package' above: was two top-level
      // steps ('forms' then 'users'), now two phases of this one 'forms'
      // step.
      case 'forms':
        body =
          formsPhase === 'form' ? (
            draft.package ? (
              <ProductInfoStep
                backendProductIds={draft.package.backendProductIds}
                company={draft.company}
                billing={draft.billing}
                onSubmit={async (formResponses) => {
                  if (!customerId) return;
                  try {
                    await submitForms({ customerId, formResponses }).unwrap();
                    setFormsPhase('users');
                    if (winningThankYou) setThankYouOverlay(winningThankYou);
                  } catch (err) {
                    const parsed = parseApiError(err, 'Failed to save form responses.');
                    dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                  }
                }}
                // Back is safe again now that Company/Package/Billing/Payment
                // all render locked/view-only once `customerId` is set (see
                // their own `readOnly` props above) — going back no longer
                // means going back to an *editable* copy of already-paid-for
                // details, just a look at them.
                onBack={() => goBack('forms')}
              />
            ) : null
          ) : (
            <AddUserStep
              initial={draft.users}
              customerId={customerId ?? undefined}
              // Only meaningful for an existing company — a brand-new one
              // can't already have anyone on it, so the live-check is skipped
              // entirely in that case (see AddUserStep's own handling).
              companyId={draft.company?.companyMode === 'existing' ? draft.company.companyId : undefined}
              onSubmit={(users) => {
                setDraft((d) => ({ ...d, users }));
                setIsComplete(true);
              }}
              onBack={() => setFormsPhase('form')}
            />
          );
        break;

      default:
        body = null;
    }
  }

  return (
    <>
      {/* 2026-09-15 — same Card+PageHeader+WizardStepper chrome as the
          internal onboarding wizard (OnboardingWizardPage.tsx), not a
          separate look — the only external-specific part is this outer
          wrapper providing a page background/scroll region, since this is a
          standalone public route with no AppShell around it to supply one. */}
      <div className="flex h-screen justify-center overflow-y-auto bg-muted/30 px-4 py-8">
        <div className="flex w-full max-w-3xl flex-col">
          <PageHeader
            title="Client Registration"
            description="Public self-registration for prospective clients. A BM Admin reviews and activates your account after you submit."
          />
          {isComplete ? null : (
            <div className="rounded-t-xl border border-b-0 bg-card px-6 py-5 shadow-sm">
              <WizardStepper
                steps={EXTERNAL_STEPS}
                currentStep={currentStep}
                completedSteps={completedSteps}
                // Free to navigate to any earlier, already-visited step even
                // after payment — Company/Package/Billing/Payment each
                // render locked/view-only once `customerId` is set (their
                // own `readOnly` props), so this is a look-back, not a way
                // to re-edit what's already been paid for.
                onStepClick={(key) => goToStep(key as ExternalStepKey)}
              />
            </div>
          )}
          <Card className={cn(isComplete ? undefined : 'rounded-t-none border-t-0')}>
            <CardContent className="p-6">{body}</CardContent>
          </Card>
        </div>
      </div>

      {/* Self-dismissing celebratory overlay for a form template's optional
          thank-you screen — mirrors OnboardingWizardPage.tsx's identical
          wiring. The real transition (setFormsPhase, above) already fired
          unconditionally before this ever opens. */}
      <Dialog open={!!thankYouOverlay} onOpenChange={(open) => { if (!open) setThankYouOverlay(null); }}>
        <DialogContent className="sm:max-w-md">
          {thankYouOverlay && (
            <FormThankYouScreen
              heading={thankYouOverlay.heading}
              message={thankYouOverlay.message}
              accentColor={thankYouOverlay.accentColor}
              onContinue={() => setThankYouOverlay(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <ToastRegion />
    </>
  );
}
