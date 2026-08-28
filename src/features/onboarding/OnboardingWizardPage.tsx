import { useCallback, useMemo, useState } from 'react';
import type { ProductId } from '@/types/domain';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { toastPushed } from '@/features/ui/toastSlice';

import {
  useActivateOnboardingCustomerMutation,
  useCreateOnboardingCustomerMutation,
  useRecordOnboardingPaymentMutation,
  useSubmitOnboardingBillingMutation,
  useSubmitOnboardingFormsMutation,
  useSubmitOnboardingPlanMutation,
  useSubmitOnboardingProductsMutation,
  useSubmitOnboardingUsersMutation,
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

  const [createCustomer] = useCreateOnboardingCustomerMutation();
  const [submitProducts] = useSubmitOnboardingProductsMutation();
  const [submitPlan] = useSubmitOnboardingPlanMutation();
  const [submitBilling] = useSubmitOnboardingBillingMutation();
  const [recordPayment] = useRecordOnboardingPaymentMutation();
  const [submitForms] = useSubmitOnboardingFormsMutation();
  const [submitUsers] = useSubmitOnboardingUsersMutation();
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
                goNext('company');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to create customer record.') }));
              }
            }}
          />
        );

      case 'products':
        return (
          <ProductsStep
            initial={draft.products}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, products: values }));
              if (!customerId) {
                dispatch(toastPushed({ variant: 'destructive', message: 'Customer ID missing — restart the wizard.' }));
                return;
              }
              try {
                await submitProducts({ customerId, backendProductIds: values.backendProductIds }).unwrap();
                goNext('products');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save product selection.') }));
              }
            }}
            onBack={() => goBack('products')}
          />
        );

      case 'plan':
        return (
          <PlanStep
            initial={draft.plan}
            productIds={(draft.products?.productIds ?? []) as ProductId[]}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, plan: { planId: values.planId, planType: values.planType, notes: values.notes } }));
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
                  billingCycle: draft.plan.planType === 'annual' ? 'ANNUAL' : 'MONTHLY',
                  firstBillingDate: values.firstBillingDate,
                  ...(draft.plan.notes !== undefined && { planNotes: draft.plan.notes }),
                }).unwrap();
                await submitBilling({
                  customerId,
                  billingEmail: values.billingEmail,
                  ...(values.notes !== undefined && { billingNotes: values.notes }),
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
            clientEmail={draft.company?.contactEmail}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, payment: values }));
              if (!customerId) return;
              try {
                await recordPayment({ customerId }).unwrap();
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
            initial={draft.productForm}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, productForm: values }));
              if (!customerId) return;
              const backendProductIds = draft.products?.backendProductIds ?? [];
              try {
                await submitForms({
                  customerId,
                  formResponses: backendProductIds.map((productId) => ({
                    productId,
                    responses: {
                      monthlyVolume: values.monthlyVolume,
                      operatingRegions: values.operatingRegions,
                      ...(values.currentAts !== undefined && { currentAts: values.currentAts }),
                      useCase: values.useCase,
                      ...(values.hiringTeamSize !== undefined && { hiringTeamSize: values.hiringTeamSize }),
                      ...(values.goLiveDate !== undefined && { goLiveDate: values.goLiveDate }),
                    },
                  })),
                }).unwrap();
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
            primaryContact={{
              fullName: draft.company?.contactName ?? '',
              email: draft.company?.contactEmail ?? '',
            }}
            onSubmit={async (users) => {
              setDraft((d) => ({ ...d, users }));
              if (!customerId) return;
              try {
                await submitUsers({
                  customerId,
                  users: users.map((u) => ({
                    email: u.email,
                    name: u.fullName,
                    ...(u.isPrimary && { isPrimary: u.isPrimary }),
                  })),
                }).unwrap();
                goNext('users');
              } catch (err) {
                dispatch(toastPushed({ variant: 'destructive', message: extractErrorMessage(err, 'Failed to save users.') }));
              }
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
    activateCustomer,
    createCustomer,
    currentStep,
    customerId,
    dispatch,
    draft,
    goBack,
    goNext,
    handleActivate,
    isActivating,
    recordPayment,
    resetWizard,
    result,
    submitBilling,
    submitForms,
    submitPlan,
    submitProducts,
    submitUsers,
  ]);

  return (
    <>
      <PageHeader
        title="Onboard new client"
        description="Internal 8-step client onboarding wizard. All BM data is committed on activation; nothing is written to ATS or Funnel until you finish."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Onboarding Wizard' },
        ]}
      />

      <Card>
        <CardContent className="p-6">
          {result ? null : (
            <WizardStepper
              currentStep={currentStep}
              completedSteps={completedSteps}
              onStepClick={goToStep}
            />
          )}
          {stepBody}
        </CardContent>
      </Card>
    </>
  );
}
