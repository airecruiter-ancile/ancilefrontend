import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProductId } from '@/types/domain';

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
import { PaymentStep } from './steps/PaymentStep';
import { PlanStep } from './steps/PlanStep';
import { ProductFormStep } from './steps/ProductFormStep';
import { ProductsStep } from './steps/ProductsStep';
import { ReviewStep } from './steps/ReviewStep';
import { SuccessStep } from './steps/SuccessStep';
import { UsersStep } from './steps/UsersStep';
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
  const [submitPlan] = useSubmitOnboardingPlanMutation();
  const [recordPayment] = useRecordOnboardingPaymentMutation();
  const [submitForms] = useSubmitOnboardingFormsMutation();
  const [activateCustomer, { isLoading: isActivating }] = useActivateOnboardingCustomerMutation();

  const [currentStep, setCurrentStep] = useState<WizardStepKey>('company');
  const [draft, setDraft] = useState<OnboardingDraft>({});
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<WizardStepKey[]>([]);
  const [result, setResult] = useState<ActivationResult | null>(null);

  const goToStep = useCallback((step: WizardStepKey) => {
    setCurrentStep(step);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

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
      markCompleted('review');
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${draft.company?.name ?? 'Customer'} activated. ${draft.users?.length ?? 0} invitation(s) sent.`,
        }),
      );
    } catch (err) {
      dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Could not activate. Please try again.') }));
    }
  }, [activateCustomer, customerId, dispatch, draft, markCompleted]);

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
            isSubmitting={isCreatingCustomer}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, company: values }));
              try {
                const res = await createCustomer({
                  name: values.name,
                  primaryContactName: values.contactName,
                  primaryEmail: values.contactEmail,
                  ...(values.registrationNumber !== undefined && { registrationNumber: values.registrationNumber }),
                  ...(values.jobTitle !== undefined && { jobTitle: values.jobTitle }),
                  ...(values.contactPhone !== undefined && { phone: values.contactPhone }),
                  ...(values.address !== undefined && { address: values.address }),
                  ...(values.industry !== undefined && { industry: values.industry }),
                  ...(values.companySize !== undefined && { companySize: values.companySize }),
                }).unwrap();
                setCustomerId(res.id);
                // The backend creates the primary ClientUser row atomically
                // with the customer (from this same contact info) — seed the
                // wizard's local draft to match, so the Users step shows the
                // primary as already added instead of prompting to re-add
                // the same email (which would now 409 as a duplicate).
                setDraft((d) => ({
                  ...d,
                  users: [{ id: crypto.randomUUID(), fullName: values.contactName, email: values.contactEmail, isPrimary: true }],
                }));
                goNext('company');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to create customer record.');
                // A duplicate-client conflict or field validation error gets
                // its own banner/inline message inside CompanyStep — re-throw
                // so its catch block can render that instead of double
                // surfacing the same failure as a toast too.
                if (!isDuplicateConflict(parsed) && !isFieldValidationError(parsed)) {
                  dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                }
                throw err;
              }
            }}
          />
        );

      case 'products':
        return (
          <ProductsStep
            initial={draft.products}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, products: values }));
              goNext('products');
            }}
            onBack={() => goBack('products')}
          />
        );

      case 'plan':
        return (
          <PlanStep
            initial={draft.plan}
            productIds={(draft.products?.productIds ?? []) as ProductId[]}
            backendProductIds={draft.products?.backendProductIds ?? []}
            onSubmit={(values) => {
              const [pkgId] = values.planId.split(':');
              setDraft((d) => ({ ...d, plan: { planId: pkgId, planType: values.planType, notes: values.notes } }));
              goNext('plan');
            }}
            onBack={() => goBack('plan')}
          />
        );

      case 'billing':
        return (
          <BillingStep
            initial={draft.billing}
            defaultBillingEmail={draft.company?.contactEmail}
            planType={draft.plan?.planType}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              if (!customerId || !draft.plan) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Previous steps incomplete.' }));
                return;
              }
              try {
                await submitPlan({
                  customerId,
                  planId: draft.plan.planId,
                  billingCycle: draft.plan.planType === 'annual' ? 'ANNUAL' : draft.plan.planType === 'weekly' ? 'WEEKLY' : 'MONTHLY',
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
            backendProductIds={draft.products?.backendProductIds ?? []}
            onSubmit={async (formResponses) => {
              if (!customerId) return;
              try {
                await submitForms({ customerId, formResponses }).unwrap();
                goNext('productForm');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save form responses.') }));
              }
            }}
            onBack={() => goBack('productForm')}
          />
        );

      case 'users':
        return (
          <UsersStep
            initial={draft.users}
            customerId={customerId ?? undefined}
            onSubmit={(users) => {
              // Each user was already persisted individually as it was
              // added (UsersStep's own addOnboardingUser call) — nothing
              // left to save here, and re-submitting the whole list via the
              // bulk endpoint would now fail with 409s (every email already
              // exists). Next just records the final list and advances.
              setDraft((d) => ({ ...d, users }));
              goNext('users');
            }}
            onBack={() => goBack('users')}
          />
        );

      case 'review':
        return (
          <ReviewStep
            draft={draft}
            isActivating={isActivating}
            onActivate={handleActivate}
            onBack={() => goBack('review')}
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
    isActivating,
    isCreatingCustomer,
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
          description="Internal 8-step client onboarding wizard. All BM data is committed on activation; nothing is written to ATS or Funnel until you finish."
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
