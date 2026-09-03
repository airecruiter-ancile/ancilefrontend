import { useCallback, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { ToastRegion } from '@/components/ToastRegion';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, isFieldValidationError, parseApiError } from '@/lib/api/apiError';

import {
  useCreateExternalCustomerMutation,
  useRecordExternalPaymentMutation,
  useSubmitExternalFormsMutation,
  useSubmitExternalPlanMutation,
} from './api';
import { ExternalRegistrationChrome } from './ExternalRegistrationChrome';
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
                // The backend creates the primary ClientUser row atomically
                // with the customer (from this same contact info) — seed the
                // draft to match, so the Users step shows the primary as
                // already added instead of prompting to re-add the same
                // email (which would now 409 as a duplicate).
                setDraft((d) => ({
                  ...d,
                  users: [{ id: crypto.randomUUID(), fullName: values.contactName, email: values.contactEmail, isPrimary: true }],
                }));
                goToStep('product');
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

      case 'product':
        body = (
          <SelectProductStep
            initial={draft.products}
            onSubmit={(selection) => {
              setDraft((d) => ({ ...d, products: selection }));
              goToStep('package');
            }}
            onBack={() => goBack('product')}
          />
        );
        break;

      case 'package':
        body = draft.products ? (
          <SelectPackageStep
            initial={draft.package}
            products={draft.products}
            onSubmit={(selection) => {
              setDraft((d) => ({ ...d, package: selection }));
              goToStep('billing');
            }}
            onBack={() => goBack('package')}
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
        body = draft.products ? (
          <ProductInfoStep
            backendProductIds={draft.products.backendProductIds}
            onSubmit={async (formResponses) => {
              if (!customerId) return;
              try {
                await submitForms({ customerId, formResponses }).unwrap();
                goToStep('users');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to save form responses.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
            onBack={() => goBack('forms')}
          />
        ) : null;
        break;

      case 'users':
        body = (
          <AddUserStep
            initial={draft.users}
            customerId={customerId ?? undefined}
            onSubmit={(users) => {
              setDraft((d) => ({ ...d, users }));
              setIsComplete(true);
            }}
            onBack={() => goBack('users')}
          />
        );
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
