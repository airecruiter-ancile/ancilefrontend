import { useCallback, useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { selectSession } from '@/features/auth/authSlice';
import { useActivateOnboardingMutation } from '@/features/onboarding/api';
import { toastPushed } from '@/features/ui/toastSlice';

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
import type {
  OnboardingDraft,
  WizardStepKey,
} from './types';
import { WIZARD_STEPS } from './types';

const STEP_ORDER: WizardStepKey[] = WIZARD_STEPS.map((s) => s.key);

interface ActivationResult {
  clientId: string;
  clientName: string;
  usersInvited: number;
}

export default function OnboardingWizardPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [activateOnboarding, { isLoading: isActivating }] =
    useActivateOnboardingMutation();

  const [currentStep, setCurrentStep] = useState<WizardStepKey>('company');
  const [draft, setDraft] = useState<OnboardingDraft>({});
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
    if (
      !draft.company ||
      !draft.products ||
      !draft.plan ||
      !draft.billing ||
      !draft.payment ||
      !draft.productForm ||
      !draft.users?.length
    ) {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'One or more required steps are incomplete.',
        }),
      );
      return;
    }
    try {
      const res = await activateOnboarding({
        company: draft.company,
        productIds: draft.products.productIds,
        planId: draft.plan.planId,
        billing: {
          cycle: draft.billing.cycle,
          billingEmail: draft.billing.billingEmail,
          firstBillingDate: draft.billing.firstBillingDate,
        },
        paymentMethod: draft.payment.method,
        productForm: {
          monthlyVolume: draft.productForm.monthlyVolume,
          operatingRegions: draft.productForm.operatingRegions,
          currentAts: draft.productForm.currentAts,
          useCase: draft.productForm.useCase,
          hiringTeamSize: draft.productForm.hiringTeamSize,
          goLiveDate: draft.productForm.goLiveDate,
        },
        users: draft.users.map((u) => ({
          fullName: u.fullName,
          email: u.email,
          isPrimary: u.isPrimary,
        })),
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      setResult({
        clientId: res.clientId,
        clientName: draft.company.name,
        usersInvited: draft.users.length,
      });
      markCompleted('review');
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${draft.company.name} activated. ${draft.users.length} invitation(s) sent.`,
        }),
      );
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Could not activate this client. Please try again.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  }, [activateOnboarding, dispatch, draft, markCompleted, session?.displayName]);

  const resetWizard = useCallback(() => {
    setDraft({});
    setCompletedSteps([]);
    setResult(null);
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
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, company: values }));
              goNext('company');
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
            productIds={draft.products?.productIds ?? []}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, plan: values }));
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
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, billing: values }));
              goNext('billing');
            }}
            onBack={() => goBack('billing')}
          />
        );
      case 'payment':
        return (
          <PaymentStep
            initial={draft.payment}
            clientEmail={draft.company?.contactEmail}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, payment: values }));
              goNext('payment');
            }}
            onBack={() => goBack('payment')}
          />
        );
      case 'productForm':
        return (
          <ProductFormStep
            initial={draft.productForm}
            onSubmit={(values) => {
              setDraft((d) => ({ ...d, productForm: values }));
              goNext('productForm');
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
            onSubmit={(users) => {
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
    currentStep,
    draft,
    goBack,
    goNext,
    handleActivate,
    isActivating,
    result,
    resetWizard,
  ]);

  return (
    <>
      <PageHeader
        title="Onboard new client"
        description="Internal 8-step client onboarding wizard. All BM data is committed on activation; nothing is written to ATS or Funnel until you finish."
      />

      <Card>
        <CardContent className="p-6 overflow-y-auto max-h-[calc(100vh-15rem)]">
          {result ? null : (
            <WizardStepper
              currentStep={currentStep}
              completedSteps={completedSteps}
            />
          )}
          {stepBody}
        </CardContent>
      </Card>
    </>
  );
}
