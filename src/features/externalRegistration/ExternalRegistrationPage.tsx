import { ArrowRight, Clock, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { ToastRegion } from '@/components/ToastRegion';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FormThankYouScreen } from '@/features/formBuilder/FormThankYouScreen';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

import {
  useCreateExternalCustomerMutation,
  useGetExternalFormTemplatesByProductsQuery,
  useSubmitExternalFormsMutation,
  useSubmitExternalResumePlanMutation,
} from './api';
import './clientOpsTheme.css';
import { ClientOpsShell } from './ClientOpsShell';
import {
  clearExternalDraft,
  readExternalDraft,
  writeExternalDraft,
  type StoredExternalDraft,
} from './externalDraftStorage';
import { BillingCycleToBackend } from './schemas';
import { CompanyDetailsStep } from './steps/CompanyDetailsStep';
import { CompleteStep } from './steps/CompleteStep';
import { GuestPaymentStep } from './steps/GuestPaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';
import { SelectPackageStep } from './steps/SelectPackageStep';
import { BillingDetailsStep } from './steps/BillingDetailsStep';
import {
  EXTERNAL_STEPS,
  getWinningPackageSelection,
  type ExternalDraft,
  type ExternalStepKey,
  type PackageSelection,
} from './types';
import { useClientOpsDarkMode } from './useClientOpsDarkMode';

import type { ExternalBillingFormInput } from './schemas';
import type { SubmitExternalPlanSubscriptionArgs } from './api';

/**
 * One entry per selected package (0-1 Main + N Add-ons, 2026-09-29) — shared
 * by the one `submitExternalPlan` call site below. `billingEmail`/`notes`
 * come from the one shared Billing step, so every entry carries the same
 * value, mirroring the internal onboarding wizard's own
 * `buildSubscriptionArgs`.
 */
function buildSubscriptionArgs(
  pkg: PackageSelection,
  billing: ExternalBillingFormInput,
): SubmitExternalPlanSubscriptionArgs[] {
  return (pkg.selections ?? []).map((s) => ({
    planId: s.packageId,
    billingCycle: BillingCycleToBackend[s.billingCycle],
    billingEmail: billing.billingEmail,
    ...(billing.notes !== undefined && { planNotes: billing.notes }),
    isMain: s.isMain,
  }));
}

export default function ExternalRegistrationPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  // 2026-09-15 — deferred-until-payment-succeeds: Company/Package/Billing
  // stay pure draft state (no mutation fired), and the first real write is
  // createCustomer at Payment step success (see the 'payment' case below) —
  // not here at all anymore.
  const { isDark, toggleDark } = useClientOpsDarkMode();
  const [createCustomer] = useCreateExternalCustomerMutation();
  // onboarding-staging-review.spec.md Addendum 4 — NOT the plain
  // submitExternalPlan/recordExternalPayment pair this call site used
  // before: create()'s own email-reuse branch can map this fresh
  // registration onto an EXISTING Client who may already hold an active
  // Main package, which the plain `/billing` route still hard-400s on with
  // no deferral. This endpoint defers that conflict instead, and folds the
  // payment-method save in too (never a second charge — see its own doc
  // comment in api.ts), so only one call replaces what used to be two.
  const [submitResumePlan] = useSubmitExternalResumePlanMutation();
  const [submitForms] = useSubmitExternalFormsMutation();

  const [currentStep, setCurrentStep] = useState<ExternalStepKey>('company');
  const [draft, setDraft] = useState<ExternalDraft>({});
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [isComplete, setIsComplete] = useState(false);
  // onboarding-staging-review.spec.md Addendum 4 — set when submitResumePlan
  // returns `pendingSubscriptionConflict: true` (this registration's email
  // matched an existing Client who already has another active Main
  // package). 2026-10-15 — no longer blocks Forms: a deferred Main-package
  // conflict never blocks the form itself (same rule ClientResumePage.tsx's
  // own PENDING_FORMS case already follows for the identical scenario,
  // "the form should come at any cost") — this flag now only drives the
  // inline "still under review" banner shown inside `case 'forms':` below,
  // not a page-level gate. (Distinct from `needsPackageSelection`-style
  // blocking, which is for when no package has been picked at all yet —
  // not applicable here, since payment and package selection are already
  // done by the time this flag is ever set.)
  const [packagePendingReview, setPackagePendingReview] = useState(false);
  // onboarding-staging-review.spec.md Addendum 2 — set when createCustomer()
  // returns a staged response (`id: null`) instead of a real customer, i.e.
  // the primary contact's email already belongs to a Client under a
  // DIFFERENT Company. Distinct from packagePendingReview: no real
  // Client/OnboardingRequest exists yet at all here, so submitResumePlan is
  // never called — there is no customerId to call it with.
  const [registrationPendingReview, setRegistrationPendingReview] = useState(false);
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

  // 2026-09-29 — which package's products feed Other Info's forms: the
  // top-priority package (Main if selected, else the first Add-on picked)
  // UNLESS it has no product with a published form, in which case the next
  // package in that same priority order that DOES have one wins instead —
  // see getWinningPackageSelection's own doc comment for the full rule.
  // Determining that requires knowing, up front, which of EVERY selected
  // package's products have a form, so this queries the union of all of
  // them in one shot (not just the eventual winner's) — a deliberate
  // reversion of a narrower, winner-only query used for a few hours earlier
  // today, before this fall-through rule existed.
  const allSelectedProductIds = useMemo(
    () => [...new Set((draft.package?.selections ?? []).flatMap((s) => s.backendProductIds))],
    [draft.package],
  );
  const { data: allFormResults } = useGetExternalFormTemplatesByProductsQuery(allSelectedProductIds, {
    skip: allSelectedProductIds.length === 0,
  });
  const productsWithForm = useMemo(
    () => new Set((allFormResults ?? []).filter((r) => r.template).map((r) => r.productId)),
    [allFormResults],
  );
  const backendProductIds =
    getWinningPackageSelection(draft.package, productsWithForm)?.backendProductIds ?? [];

  // Mirrors OnboardingWizardPage.tsx — shows a self-dismissing "thank you"
  // overlay right after a successful Forms submit, without touching
  // ProductInfoStep's own props/transition logic. Derived straight from the
  // union query above (filtered to the winning package's own products)
  // rather than a second query — the union already has everything needed.
  const winningThankYou = useMemo(() => {
    const winning = (allFormResults ?? []).find(
      (r) => backendProductIds.includes(r.productId) && r.template,
    )?.template;
    if (!winning?.thankYouEnabled) return null;
    return {
      heading: winning.thankYouHeading,
      message: winning.thankYouMessage,
      accentColor: winning.thankYouAccentColor,
    };
  }, [allFormResults, backendProductIds]);
  const [thankYouOverlay, setThankYouOverlay] = useState<{
    heading?: string | null;
    message?: string | null;
    accentColor?: string | null;
  } | null>(null);

  // Pre-payment autosave (2026-09-21) — a same-browser snapshot that can
  // restore progress after a crash/tab-close/lost-connection, since nothing
  // here has a backend row to resume from until payment succeeds below.
  // Runs once; any snapshot found is stale-capped inside readExternalDraft
  // itself. 2026-10-08 — no longer applied silently: a snapshot left behind
  // by an ABANDONED attempt (closed before payment, never cleared) was
  // found resurrecting a previous, unrelated visitor's name/email/phone —
  // same browser, different person — silently pre-filling the new visitor's
  // Company and Other Info steps with someone else's data. Staged here
  // instead and only applied if the visitor explicitly confirms via the
  // dialog below; declining (or a snapshot not existing at all) starts
  // genuinely blank.
  const hasHydratedDraftRef = useRef(false);
  const [pendingResumeDraft, setPendingResumeDraft] = useState<StoredExternalDraft | null>(null);
  // Flips exactly once, the moment a resume is confirmed — used as a `key`
  // on each step below to force a fresh mount, since react-hook-form only
  // reads `initial`/`defaultValues` once at mount: without this, a resume
  // landing on an already-mounted step (e.g. Company, mounted blank before
  // the dialog's answer comes in) would update `draft` state but the form's
  // own fields would silently stay empty.
  const [resumeApplied, setResumeApplied] = useState(false);
  useEffect(() => {
    if (hasHydratedDraftRef.current) return;
    hasHydratedDraftRef.current = true;
    const stored = readExternalDraft();
    // Only worth asking about if the visitor actually typed something —
    // `draft.company` only ever gets set from CompanyDetailsStep's own
    // onSubmit (see the Company step below), whose zod schema already
    // requires non-empty clientName/clientEmail/contactName/contactEmail,
    // so any stored company here is never blank placeholder state. Still
    // guarded explicitly (trim-checked, not just truthy) as a safety net —
    // a prompt offering to "continue" an empty draft is just confusing.
    const hasContent = !!(
      stored?.draft.company &&
      (stored.draft.company.name?.trim() ||
        stored.draft.company.clientName?.trim() ||
        stored.draft.company.contactName?.trim() ||
        stored.draft.company.contactEmail?.trim())
    );
    if (!hasContent) return;
    setPendingResumeDraft(stored);
  }, []);

  const resumePendingDraft = useCallback(() => {
    if (!pendingResumeDraft) return;
    setDraft(pendingResumeDraft.draft);
    setCurrentStep(pendingResumeDraft.currentStep);
    setFurthestStepIndex((prev) =>
      Math.max(prev, EXTERNAL_STEPS.findIndex((s) => s.key === pendingResumeDraft.currentStep)),
    );
    setResumeApplied(true);
    setPendingResumeDraft(null);
  }, [pendingResumeDraft]);

  const discardPendingDraft = useCallback(() => {
    clearExternalDraft();
    setPendingResumeDraft(null);
  }, []);

  // Debounced mirror of every draft/step change — stops once a real backend
  // row exists (customerId set at payment success below, which also clears
  // the snapshot directly) since from that point on there's server-side
  // state to fall back to instead. Also held off while a resume prompt is
  // still awaiting an answer — this page's still-blank initial state would
  // otherwise overwrite the very snapshot the prompt is asking about before
  // the visitor ever responds.
  useEffect(() => {
    if (isComplete || customerId || pendingResumeDraft) return;
    const timeout = window.setTimeout(() => {
      writeExternalDraft(draft, currentStep);
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [draft, currentStep, isComplete, customerId, pendingResumeDraft]);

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
  } else if (registrationPendingReview) {
    // 2026-10-15 — packagePendingReview no longer has an equivalent
    // page-level block (see its own doc comment above): a deferred
    // Main-package conflict shows an inline banner inside `case 'forms':`
    // instead, since a real Client/customerId already exists by then.
    // registrationPendingReview is different — no real Client/
    // OnboardingRequest exists yet at all in that case, so there is
    // nothing to submit a form against, and this full-page block stays.
    body = (
      <div className="text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-sky-50 text-sky-600">
          <Clock className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-semibold text-slate-900">Thanks — almost there</h2>
        <p className="mt-2 text-sm text-slate-600">
          Your payment has been received and your registration is under review by our team — we&apos;ll email you
          once it&apos;s confirmed. No further action is needed from you right now.
        </p>
      </div>
    );
  } else {
    switch (currentStep) {
      case 'company':
        // 2026-09-15 — deferred-until-payment-succeeds: no backend call here
        // anymore — Company/Package/Billing all stay pure local state until
        // the Payment step's card charge actually succeeds (see the
        // 'payment' case below, which is what creates this for real).
        body = (
          <CompanyDetailsStep
            // react-hook-form only reads `initial` once, at mount, as its
            // `defaultValues` — resumePendingDraft() (above) sets `draft`
            // AFTER this step has already mounted with no data, so without
            // a key forcing a fresh mount the resumed values would silently
            // never reach the form. `resumeApplied` flips exactly once, the
            // moment a confirmed resume lands.
            key={resumeApplied ? 'resumed' : 'fresh'}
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
            key={resumeApplied ? 'resumed' : 'fresh'}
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
        // submitResumePlan call until Payment succeeds.
        body = draft.package ? (
          <BillingDetailsStep
            key={resumeApplied ? 'resumed' : 'fresh'}
            initial={draft.billing}
            defaultBillingEmail={draft.company?.clientEmail || draft.company?.contactEmail}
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
        // No Back here (2026-10-07 — previously offered one): payment is a
        // one-way gate, same as 'forms' below has never had a Back of its
        // own — once customerId exists there is nothing left to go back TO
        // (Company/Package/Billing/Payment are all sealed, see
        // disabledSteps above), only forward to the one remaining step.
        body = customerId ? (
          <div className="space-y-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Payment details</p>
              <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Payment completed</h2>
              <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">
                Your payment has already been processed and can&apos;t be changed here.
              </p>
            </div>
            <div className="flex justify-start pt-2">
              <Button type="button" onClick={() => goToStep('forms')}>
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : draft.company && draft.package && draft.billing ? (
          <GuestPaymentStep
            company={draft.company}
            pkg={draft.package}
            onSubmit={async (stripeCustomerId, paymentMethodId, stripeInvoiceId) => {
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

                // Company/client identity mismatch — staged for staff review
                // instead of rejected (the card charge already succeeded, so
                // this must never read as a failure to the client). No real
                // Client/OnboardingRequest exists yet, so there is nothing to
                // attach a plan to — submitResumePlan is skipped entirely.
                if ('staged' in res) {
                  clearExternalDraft();
                  setRegistrationPendingReview(true);
                  return;
                }

                const planResult = await submitResumePlan({
                  customerId: res.id,
                  subscriptions: buildSubscriptionArgs(pkg, billing),
                  paymentMethodId,
                  stripeInvoiceId,
                }).unwrap();

                // A real backend row now exists — the pre-payment local
                // snapshot's job is done, and leaving it around risks it
                // resurrecting on a later, unrelated /register visit.
                clearExternalDraft();
                setCustomerId(res.id);
                // 2026-10-15 — advances to Forms either way now; a pending
                // Main-package conflict only sets the banner flag, it no
                // longer blocks the step itself (see packagePendingReview's
                // own doc comment above).
                if (planResult.pendingSubscriptionConflict) {
                  setPackagePendingReview(true);
                }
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

      // The primary ClientUser row is already created atomically with the
      // customer (backend's CustomerRepository.createWithPrimaryUser) — there
      // used to be a second "Account users" sub-screen here to optionally add
      // a secondary user, but that's redundant with this step's own final
      // Submit action, and ClientResumePage's own PENDING_FORMS case never
      // had it to begin with. Submitting the dynamic form now finishes
      // registration directly, matching that.
      case 'forms':
        body = draft.package ? (
          <div className="flex flex-col gap-3">
            {/* 2026-10-15 — a deferred Main-package conflict never blocks
                the form itself (same rule ClientResumePage.tsx's own
                PENDING_FORMS case already follows for the identical
                scenario) — this is just a heads-up that the PACKAGE side is
                still pending staff review, shown alongside the form rather
                than instead of it. */}
            {packagePendingReview && (
              <div className="shrink-0 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200">
                Your package selection is still under review by our team — you can go ahead and complete the
                form below in the meantime.
              </div>
            )}
            <ProductInfoStep
              // 2026-09-29 — only the winning package's products (see
              // getWinningPackageSelection, computed above with the
              // fall-through-to-next-package-with-a-form rule applied) — every
              // other selected package is still billed/provisioned, it just
              // contributes no form fields.
              backendProductIds={backendProductIds}
              company={draft.company}
              billing={draft.billing}
              onSubmit={async (formResponses) => {
                if (!customerId) return;
                try {
                  await submitForms({ customerId, formResponses }).unwrap();
                  setIsComplete(true);
                  if (winningThankYou) setThankYouOverlay(winningThankYou);
                } catch (err) {
                  const parsed = parseApiError(err, 'Failed to save form responses.');
                  dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                }
              }}
              // No onBack here at all — 'forms' is only ever reached after
              // payment has already succeeded (customerId is set before
              // goToStep('forms') is called, in the payment step's own
              // onSubmit above), so there's nothing left to go back TO. Back
              // *within* this step's own pages (page 2+ of a paginated form)
              // still works — that's ProductInfoStep's own in-form pagination
              // Back, unrelated to this prop, which only ever governs leaving
              // the step entirely from its first page.
            />
          </div>
        ) : null;
        break;

      default:
        body = null;
    }
  }

  return (
    <>
      {/* "Client Operations" branded shell (2026-09-24) — scoped orange/cream
          theme + dark mode via `client-ops-theme`/`dark` classes here (see
          clientOpsTheme.css's header comment for why this can't leak to any
          other route). Replaces the old PageHeader+WizardStepper+Card chrome;
          this div is also the page's own scroll region, same role the old
          outer wrapper played (index.css sets html/body/#root to
          `overflow: hidden` for the internal dashboard shell's own scroll
          container, which doesn't apply here).

          `bg-background text-foreground` here (not just left to inherit)
          because shadcn primitives like Label and the outline Button
          variant set no color of their own — they normally inherit it from
          `<body>`'s own `text-foreground`, but `<body>` sits OUTSIDE this
          scoped theme and still resolves the global (blue-theme) var. This
          div is the actual root of the scoped palette, so it must establish
          the baseline color itself, same as `body` does for the rest of the
          app (found live: labels/outline-button text were unreadable in
          dark mode, inheriting the global dark-navy foreground instead of
          this theme's near-white one). */}
      <div className={cn('client-ops-theme h-screen overflow-y-auto bg-background text-foreground', isDark && 'dark')}>
        <ClientOpsShell
          isDark={isDark}
          onToggleDark={toggleDark}
          steps={EXTERNAL_STEPS}
          currentStep={currentStep}
          completedSteps={completedSteps}
          // Once payment has succeeded (customerId set), every step up to
          // and including Payment is sealed — not just rendered read-only,
          // but unreachable from the sidebar at all. Previously these steps
          // only went read-only while staying clickable, which let a client
          // click back into Company/Package/Billing/Payment (and the
          // Payment-completed screen's own Back button did the same) after
          // money had already moved — there's nothing left to look back AT
          // once the only remaining step is the one-way-forward 'forms'
          // step, so the old "look-back, not a way to re-edit" reasoning no
          // longer holds once payment is the terminal state for every prior
          // step.
          disabledSteps={customerId ? EXTERNAL_STEPS.slice(0, -1).map((s) => s.key) : undefined}
          onStepClick={(key) => goToStep(key as ExternalStepKey)}
          hideStepList={isComplete}
        >
          {body}
        </ClientOpsShell>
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

      {/* 2026-10-08 — gates applying a found pre-payment snapshot behind an
          explicit choice, so a previous (possibly unrelated) visitor's
          name/email/phone on this same browser never silently pre-fills a
          new visitor's form. See the mount effect above for the full
          incident this fixes. A non-blocking corner card, not a Dialog —
          Dialog always renders a full-screen dimming overlay with no way to
          opt out, which made a simple yes/no question feel like it was
          blocking the whole page. Positioned/animated the same way
          ToastRegion's own pills are (fixed top-right, slide-in-from-right)
          for visual consistency, but kept open until the visitor actually
          answers rather than auto-dismissing like a toast. */}
      {pendingResumeDraft && (
        <div
          className="fixed right-4 z-[400] w-full max-w-sm animate-in rounded-lg border border-slate-200 bg-white p-4 shadow-lg fade-in slide-in-from-right-8 duration-300"
          style={{ top: 'calc(var(--topbar-height, 0px) + 1rem)' }}
          role="alertdialog"
          aria-label="Continue your previous registration?"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">Continue your previous registration?</p>
            <button
              type="button"
              onClick={discardPendingDraft}
              aria-label="Dismiss"
              className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:bg-black/5 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {pendingResumeDraft.draft.company?.clientName
              ? `We found an unfinished registration for "${pendingResumeDraft.draft.company.clientName}" saved on this browser.`
              : 'We found an unfinished registration saved on this browser.'}{' '}
            Continue where you left off, or start fresh.
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={discardPendingDraft}>
              Start fresh
            </Button>
            <Button type="button" size="sm" onClick={resumePendingDraft}>
              Continue
            </Button>
          </div>
        </div>
      )}

      <ToastRegion />
    </>
  );
}
