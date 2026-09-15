import { useCallback, useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { PageHeader } from '@/components/PageHeader';
import { ToastRegion } from '@/components/ToastRegion';
import { Card, CardContent } from '@/components/ui/card';
import { WizardStepper } from '@/features/onboarding/WizardStepper';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { cn } from '@/lib/utils';

import {
  useCreateExternalCustomerMutation,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useSubmitExternalPlanMutation,
} from './api';
import { BillingCycleToBackend } from './schemas';
import { AddUserStep } from './steps/AddUserStep';
import { CompanyDetailsStep } from './steps/CompanyDetailsStep';
import { CompleteStep } from './steps/CompleteStep';
import { PaymentStep } from './steps/PaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';
import { SelectPackageStep } from './steps/SelectPackageStep';
import { SelectProductStep } from './steps/SelectProductStep';
import { BillingDetailsStep } from './steps/BillingDetailsStep';
import { EXTERNAL_STEPS, type ExternalDraft, type ExternalStepKey } from './types';

export default function ExternalRegistrationPage() {
  const dispatch = useAppDispatch();
  const [createCustomer, { isLoading: isCreatingCustomer }] = useCreateExternalCustomerMutation();
  const [submitPlan] = useSubmitExternalPlanMutation();
  const [recordPayment] = useRecordExternalPaymentMutation();
  const [submitForms] = useSubmitExternalFormsMutation();

  const [currentStep, setCurrentStep] = useState<ExternalStepKey>('company');
  const [draft, setDraft] = useState<ExternalDraft>({});
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [isComplete, setIsComplete] = useState(false);

  // 2026-09-15 — 'package' and 'forms' each now hold two sub-screens (what
  // used to be their own top-level steps: product-then-package selection,
  // form-then-add-user) so the outer wizard stays at exactly 5 steps like
  // the internal one. These never move the outer stepper — only the phase
  // within the current step — so goBack() (which does move the outer
  // stepper) is only called from each pair's *first* phase.
  const [packagePhase, setPackagePhase] = useState<'product' | 'package'>('product');
  const [formsPhase, setFormsPhase] = useState<'form' | 'users'>('form');

  const goToStep = useCallback((step: ExternalStepKey) => {
    setCurrentStep(step);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, []);

  const goBack = useCallback(
    (from: ExternalStepKey) => {
      const idx = EXTERNAL_STEPS.findIndex((s) => s.key === from);
      if (idx > 0) goToStep(EXTERNAL_STEPS[idx - 1]!.key);
      else window.location.href = '/login';
    },
    [goToStep],
  );

  const stepIndex = EXTERNAL_STEPS.findIndex((s) => s.key === currentStep);

  // 2026-09-15 — steps strictly before the current one are always safe to
  // jump back to (each already has whatever draft state it needs, since you
  // had to pass through it to get here) — same "completed = already visited"
  // reasoning WizardStepper's internal-wizard caller uses, just without that
  // caller's separate explicit tracking (nothing here needs to jump
  // *forward*, so there's no distinct "submitted" state to track).
  const completedSteps = useMemo(
    () => EXTERNAL_STEPS.slice(0, stepIndex).map((s) => s.key),
    [stepIndex],
  );

  let body: React.ReactNode;

  if (isComplete) {
    body = <CompleteStep />;
  } else {
    switch (currentStep) {
      case 'company':
        body = (
          <CompanyDetailsStep
            initial={draft.company}
            isSubmitting={isCreatingCustomer}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, company: values }));
              try {
                const res = await createCustomer({
                  ...(values.companyMode === 'existing'
                    ? { companyId: values.companyId }
                    : { name: values.name }),
                  ...(values.clientName !== undefined && { clientName: values.clientName }),
                  ...(values.clientEmail !== undefined && { clientEmail: values.clientEmail }),
                  primaryContactName: values.contactName,
                  primaryEmail: values.contactEmail,
                  ...(values.contactPhone !== undefined && { phone: values.contactPhone }),
                }).unwrap();
                setCustomerId(res.id);
                // The backend creates the primary ClientUser row atomically
                // with the customer (from this same contact info) — seed the
                // draft to match, so the Users step shows the primary as
                // already added instead of prompting to re-add the same
                // email (which would now 409 as a duplicate).
                setDraft((d) => ({
                  ...d,
                  users: [{ id: crypto.randomUUID(), fullName: values.contactName, email: values.contactEmail, isPrimary: true }],
                }));
                goToStep('package');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to create your registration. Please try again.');
                // Duplicate-conflict and field-validation errors render their
                // own inline field highlight inside CompanyDetailsStep — only
                // toast here for anything else, then re-throw so its catch
                // block can react instead of double-surfacing the same
                // failure as a toast too.
                if (!isDuplicateConflict(parsed) && !isFieldValidationError(parsed)) {
                  dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                }
                throw err;
              }
            }}
            onBack={() => goBack('company')}
          />
        );
        break;

      // 2026-09-15 — was two top-level steps ('product' then 'package');
      // now two phases of this one 'package' step so the outer stepper
      // stays at 5 steps. Only the first phase's Back leaves the step
      // (goBack, moving the outer stepper) — the second phase's Back just
      // returns to the first phase of this same step.
      case 'package':
        body =
          packagePhase === 'product' ? (
            <SelectProductStep
              initial={draft.products}
              onSubmit={(selection) => {
                setDraft((d) => ({ ...d, products: selection }));
                setPackagePhase('package');
              }}
              onBack={() => goBack('package')}
            />
          ) : draft.products ? (
            <SelectPackageStep
              initial={draft.package}
              products={draft.products}
              onSubmit={(selection) => {
                setDraft((d) => ({ ...d, package: selection }));
                goToStep('billing');
              }}
              onBack={() => setPackagePhase('product')}
            />
          ) : null;
        break;

      case 'billing':
        body = draft.products && draft.package ? (
          <BillingDetailsStep
            initial={draft.billing}
            defaultBillingEmail={draft.company?.contactEmail}
            products={draft.products}
            pkg={draft.package}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              if (!customerId || !draft.package) return;
              try {
                await submitPlan({
                  customerId,
                  planId: draft.package.packageId,
                  billingCycle: BillingCycleToBackend[draft.package.billingCycle],
                  billingEmail: values.billingEmail,
                }).unwrap();
                goToStep('payment');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to save billing details.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
            onBack={() => goBack('billing')}
          />
        ) : null;
        break;

      case 'payment':
        body = customerId ? (
          <PaymentStep
            customerId={customerId}
            onSubmit={async (paymentMethodId) => {
              try {
                await recordPayment({ customerId, paymentMethodId }).unwrap();
                goToStep('forms');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to record payment.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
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
            draft.products ? (
              <ProductInfoStep
                backendProductIds={draft.products.backendProductIds}
                onSubmit={async (formResponses) => {
                  if (!customerId) return;
                  try {
                    await submitForms({ customerId, formResponses }).unwrap();
                    setFormsPhase('users');
                  } catch (err) {
                    const parsed = parseApiError(err, 'Failed to save form responses.');
                    dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
                  }
                }}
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
                onStepClick={(key) => goToStep(key as ExternalStepKey)}
              />
            </div>
          )}
          <Card className={cn(isComplete ? undefined : 'rounded-t-none border-t-0')}>
            <CardContent className="p-6">{body}</CardContent>
          </Card>
        </div>
      </div>
      <ToastRegion />
    </>
  );
}
