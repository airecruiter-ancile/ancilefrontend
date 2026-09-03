import { useCallback, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { ToastRegion } from '@/components/ToastRegion';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

import {
  useCreateExternalCustomerMutation,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useSubmitExternalPlanMutation,
} from './api';
import { ExternalRegistrationChrome } from './ExternalRegistrationChrome';
import { BillingCycleToBackend } from './schemas';
import { CompanyDetailsStep } from './steps/CompanyDetailsStep';
import { CompleteStep } from './steps/CompleteStep';
import { PaymentStep } from './steps/PaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';
import { SelectProductStep } from './steps/SelectProductStep';
import { BillingDetailsStep } from './steps/BillingDetailsStep';
import { EXTERNAL_STEPS, type ExternalDraft, type ExternalStepKey } from './types';

/** Tomorrow, as a local-calendar YYYY-MM-DD — the backend requires
 * `firstBillingDate`, but the approved design has no date picker for it
 * (its summary just reads "Estimated Start: Upon activation"), so this
 * flow silently defaults it the same way the internal wizard's BillingStep
 * defaults its own date field. */
function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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

  const activeStepMeta = EXTERNAL_STEPS.find((s) => s.key === currentStep)!;
  const stepIndex = EXTERNAL_STEPS.findIndex((s) => s.key === currentStep);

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
                  name: values.name,
                  primaryContactName: values.contactName,
                  primaryEmail: values.contactEmail,
                  ...(values.registrationNumber !== undefined && { registrationNumber: values.registrationNumber }),
                  ...(values.jobTitle !== undefined && { jobTitle: values.jobTitle }),
                  ...(values.contactPhone !== undefined && { phone: values.contactPhone }),
                  ...(values.address !== undefined && { address: values.address }),
                }).unwrap();
                setCustomerId(res.id);
                goToStep('product');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to create your registration. Please try again.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
            onBack={() => goBack('company')}
          />
        );
        break;

      case 'product':
        body = (
          <SelectProductStep
            initial={draft.product}
            onSubmit={(selection) => {
              setDraft((d) => ({ ...d, product: selection }));
              goToStep('billing');
            }}
            onBack={() => goBack('product')}
          />
        );
        break;

      case 'billing':
        body = draft.product ? (
          <BillingDetailsStep
            initial={draft.billing}
            defaultBillingEmail={draft.company?.contactEmail}
            product={draft.product}
            onSubmit={async (values) => {
              setDraft((d) => ({ ...d, billing: values }));
              if (!customerId || !draft.product) return;
              try {
                await submitPlan({
                  customerId,
                  planId: draft.product.packageId,
                  billingCycle: BillingCycleToBackend[values.billingCycle],
                  firstBillingDate: tomorrowIso(),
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

      case 'forms':
        body = draft.product ? (
          <ProductInfoStep
            backendProductId={draft.product.backendProductId}
            onSubmit={async (formResponses) => {
              if (!customerId) return;
              try {
                await submitForms({ customerId, formResponses }).unwrap();
                setIsComplete(true);
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to save form responses.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
            onBack={() => goBack('forms')}
          />
        ) : null;
        break;

      default:
        body = null;
    }
  }

  return (
    <>
      <ExternalRegistrationChrome
        currentStep={isComplete ? 'complete' : currentStep}
        title={isComplete ? 'Registration Complete' : activeStepMeta.title}
        subtitle={isComplete ? '' : `Step ${stepIndex + 1} of ${EXTERNAL_STEPS.length} — ${activeStepMeta.label}`}
      >
        {body}
      </ExternalRegistrationChrome>
      <ToastRegion />
    </>
  );
}
