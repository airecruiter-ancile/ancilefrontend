import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';

import {
  useActivateOnboardingCustomerMutation,
  useCreateOnboardingCustomerMutation,
  useRecordOnboardingPaymentMutation,
  useSubmitOnboardingFormsMutation,
  useSubmitOnboardingPlanMutation,
} from './api';
import { WizardStepper } from './WizardStepper';
import { BillingStep } from './steps/BillingStep';
import { CompanyStep } from './steps/CompanyStep';
import { PackageStep } from './steps/PackageStep';
import { PaymentStep } from './steps/PaymentStep';
import { ProductFormStep } from './steps/ProductFormStep';
import { SuccessStep } from './steps/SuccessStep';
import type { OnboardingDraft, WizardStepKey } from './types';
import { WIZARD_STEPS } from './types';

const STEP_ORDER: WizardStepKey[] = WIZARD_STEPS.map((s) => s.key);

interface ActivationResult {
  clientId: string;
  clientName: string;
  usersInvited: number;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  if (err && typeof err === 'object' && 'data' in err) {
    const data = (err as { data: unknown }).data;
    if (data && typeof data === 'object' && 'message' in data) {
      return String((data as { message: unknown }).message);
    }
  }
  return fallback;
}

export default function OnboardingWizardPage() {
  const dispatch = useAppDispatch();

  // Measured (not guessed) so the stepper's sticky offset always clears the
  // header's actual rendered height, including at breakpoints where the
  // breadcrumb/description wrap onto extra lines.
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderHeight(el.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [createCustomer, { isLoading: isCreatingCustomer }] = useCreateOnboardingCustomerMutation();
  const [submitPlan, { isLoading: isSubmittingPlan }] = useSubmitOnboardingPlanMutation();
  const [recordPayment] = useRecordOnboardingPaymentMutation();
  const [submitForms] = useSubmitOnboardingFormsMutation();
  const [activateCustomer] = useActivateOnboardingCustomerMutation();

  const [currentStep, setCurrentStep] = useState<WizardStepKey>('company');
  const [draft, setDraft] = useState<OnboardingDraft>({});
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<WizardStepKey[]>([]);
  const [result, setResult] = useState<ActivationResult | null>(null);

  const goToStep = useCallback(
    (step: WizardStepKey) => {
      // Payment is a one-way door once recorded: PaymentStep mounts a fresh
      // Stripe PaymentIntent and lets the admin confirm it against a saved
      // card, so re-entering it after recordPayment already succeeded could
      // trigger a second real charge. The stepper only makes completed steps
      // clickable (WizardStepper.tsx), and "Back" from Forms would otherwise
      // land here too, so this needs to intercept both paths in one place.
      if (step === 'payment' && completedSteps.includes('payment')) {
        dispatch(
          toastPushed({
            variant: 'info',
            message: 'Payment has already been recorded for this customer — continuing to the next step.',
          }),
        );
        setCurrentStep('productForm');
      } else {
        setCurrentStep(step);
      }
      if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    },
    [completedSteps, dispatch],
  );

  const markCompleted = useCallback((step: WizardStepKey) => {
    setCompletedSteps((prev) => (prev.includes(step) ? prev : [...prev, step]));
  }, []);

  const goNext = useCallback(
    (from: WizardStepKey) => {
      markCompleted(from);
      const idx = STEP_ORDER.indexOf(from);
      if (idx >= 0 && idx < STEP_ORDER.length - 1) {
        goToStep(STEP_ORDER[idx + 1]);
      }
    },
    [goToStep, markCompleted],
  );

  const goBack = useCallback(
    (from: WizardStepKey) => {
      const idx = STEP_ORDER.indexOf(from);
      if (idx > 0) goToStep(STEP_ORDER[idx - 1]);
    },
    [goToStep],
  );

  const handleActivate = useCallback(async () => {
    if (!customerId) {
      dispatch(toastPushed({ variant: 'destructive', message: 'Customer not created yet.' }));
      return;
    }
    try {
      await activateCustomer({ customerId }).unwrap();
      setResult({
        clientId: customerId,
        clientName: draft.company?.name ?? 'Customer',
        usersInvited: draft.users?.length ?? 0,
      });
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${draft.company?.name ?? 'Customer'} activated. ${draft.users?.length ?? 0} invitation(s) sent.`,
        }),
      );
    } catch (err) {
      dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Could not activate. Please try again.') }));
    }
  }, [activateCustomer, customerId, dispatch, draft]);

  const resetWizard = useCallback(() => {
    setDraft({});
    setCompletedSteps([]);
    setResult(null);
    setCustomerId(null);
    setCurrentStep('company');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

  const stepBody = useMemo(() => {
    if (result) {
      return (
        <SuccessStep
          clientId={result.clientId}
          clientName={result.clientName}
          usersInvited={result.usersInvited}
          onOnboardAnother={resetWizard}
        />
      );
    }

    switch (currentStep) {
      case 'company':
        return (
          <CompanyStep
            initial={draft.company}
            onSubmit={async (values) => {
              // No API call here — Company and Package are pure local-state
              // steps now. Nothing is persisted until Billing's "Next", the
              // first point the flow actually needs a real backend record
              // (Payment requires a live Stripe Customer tied to a real
              // Client row, so it can't be deferred any further than that).
              setDraft((d) => ({ ...d, company: values }));
              goNext('company');
            }}
          />
        );

      case 'package':
        return (
          <PackageStep
            initial={draft.package}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, package: values }));
              goNext('package');
            }}
            onBack={() => goBack('package')}
          />
        );

      case 'billing':
        return (
          <BillingStep
            initial={draft.billing}
            defaultBillingEmail={draft.company?.contactEmail}
            planType={draft.package?.planType}
            isSubmitting={isCreatingCustomer || isSubmittingPlan}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              if (!draft.company || !draft.package) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
                return;
              }

              // The onboarding request (and the primary ClientUser it seeds)
              // is only created here, lazily, the first time Billing is
              // submitted — Company/Package clicks never hit the network.
              let resolvedCustomerId = customerId;
              if (!resolvedCustomerId) {
                const company = draft.company;
                try {
                  const res = await createCustomer({
                    primaryContactName: company.contactName,
                    primaryEmail: company.contactEmail,
                    ...(company.clientName !== undefined && { clientName: company.clientName }),
                    ...(company.contactPhone !== undefined && { phone: company.contactPhone }),
                    ...(company.companyMode === 'existing'
                      ? { companyId: company.companyId }
                      : { newCompanyName: company.name }),
                  }).unwrap();
                  resolvedCustomerId = res.id;
                  setCustomerId(res.id);
                  // The backend creates the primary ClientUser row atomically
                  // with the customer (from this same contact info) — seed
                  // the wizard's local draft to match, so the Users step
                  // shows the primary as already added instead of prompting
                  // to re-add the same email (which would now 409).
                  setDraft((d) => ({
                    ...d,
                    users: [{ id: crypto.randomUUID(), fullName: company.contactName, email: company.contactEmail, isPrimary: true }],
                  }));
                } catch (err) {
                  const parsed = parseApiError(err, 'Failed to create customer record.');
                  if (isDuplicateConflict(parsed) || isFieldValidationError(parsed)) {
                    dispatch(
                      toastPushed({
                        variant: 'destructive',
                        message: `${parsed.message} Go back to the Company step to fix this.`,
                      }),
                    );
                  } else {
                    dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                  }
                  return;
                }
              }

              try {
                await submitPlan({
                  customerId: resolvedCustomerId,
                  planId: draft.package.planId,
                  billingCycle: draft.package.planType === 'annual' ? 'ANNUAL' : draft.package.planType === 'weekly' ? 'WEEKLY' : 'MONTHLY',
                  firstBillingDate: values.firstBillingDate,
                  billingEmail: values.billingEmail,
                  ...(values.notes !== undefined && { planNotes: values.notes }),
                }).unwrap();
                goNext('billing');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save billing details.') }));
              }
            }}
            onBack={() => goBack('billing')}
          />
        );

      case 'payment':
        return (
          <PaymentStep
            initial={draft.payment}
            customerId={customerId ?? undefined}
            clientEmail={draft.company?.contactEmail}
            clientName={draft.company?.name}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, payment: { method: values.method } }));
              if (!customerId) return;
              try {
                await recordPayment({
                  customerId,
                  paymentMethodId: values.method === 'card' ? values.paymentMethodId : undefined,
                }).unwrap();
                goNext('payment');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to record payment.') }));
              }
            }}
            onBack={() => goBack('payment')}
          />
        );

      case 'productForm':
        return (
          <ProductFormStep
            backendProductIds={draft.package?.backendProductIds ?? []}
            onSubmit={async (formResponses) => {
              if (!customerId) return;
              try {
                await submitForms({ customerId, formResponses }).unwrap();
                // Forms is the last step — no separate Users/Activate steps
                // (the primary contact was already seeded into draft.users
                // when Company was submitted). Submitting here activates the
                // customer immediately; additional users are added afterwards
                // from the client's detail page, not during onboarding.
                goNext('productForm');
                await handleActivate();
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save form responses.') }));
              }
            }}
            onBack={() => goBack('productForm')}
          />
        );

      default:
        return null;
    }
  }, [
    createCustomer,
    currentStep,
    customerId,
    dispatch,
    draft,
    goBack,
    goNext,
    handleActivate,
    isCreatingCustomer,
    isSubmittingPlan,
    recordPayment,
    resetWizard,
    result,
    submitForms,
    submitPlan,
  ]);

  return (
    <>
      {/* Sticky within <main> (AppShell's scroll container), same as the
          stepper below it — kept page-scoped rather than changed on the
          shared PageHeader component, which 17 other pages also use. */}
      <div ref={headerRef} className="sticky top-0 z-20 -mx-4 bg-background px-4 pb-4 md:-mx-6 md:px-6">
        <PageHeader
          title="Onboard new client"
          description="Internal 5-step client onboarding wizard. Submitting the Forms step activates the customer immediately; nothing is written to ATS or Funnel until then."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Onboarding Wizard' },
          ]}
        />
      </div>

      <Card>
        {result ? null : (
          // Sticky right below the header bar above (offset by its measured
          // height) so the progress indicator stays visible on every step,
          // however long that step's form runs.
          <div
            className="sticky z-10 rounded-t-xl border-b bg-card px-6 py-5"
            style={{ top: headerHeight }}
          >
            <WizardStepper
              currentStep={currentStep}
              completedSteps={completedSteps}
              onStepClick={goToStep}
            />
          </div>
        )}
        <CardContent className="p-6">
          {stepBody}
        </CardContent>
      </Card>
    </>
  );
}
