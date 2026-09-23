import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { ToastRegion } from '@/components/ToastRegion';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

import { useGetExternalResumeInfoQuery, useRecordExternalPaymentMutation, useSubmitExternalFormsMutation } from './api';
import { ExternalRegistrationChrome } from './ExternalRegistrationChrome';
import { PaymentStep } from './steps/PaymentStep';
import { ProductInfoStep } from './steps/ProductInfoStep';

/**
 * Public, unauthenticated landing page for the "continue your onboarding"
 * client emails (sent on request creation, and again as a one-time reminder
 * once payment is done but the dynamic form is still unfilled — see
 * ancilebackend's OnboardingRequestService.sendClientResumeEmail /
 * sendStaleFormsReminders). The link carries a signed, time-limited token —
 * `getResumeInfo` resolves it into just enough state (status,
 * backendProductIds) to pick up exactly where the client's onboarding
 * request currently sits, without any login.
 */
export default function ClientResumePage() {
  const { token } = useParams<{ token: string }>();
  const dispatch = useAppDispatch();
  const { data: info, isLoading, isError } = useGetExternalResumeInfoQuery(token ?? '', { skip: !token });
  const [recordPayment] = useRecordExternalPaymentMutation();
  const [submitForms] = useSubmitExternalFormsMutation();

  // Advances forward locally once a step completes, without waiting on a
  // refetch — the same "act sets state, then keep it moving" pattern
  // ExternalRegistrationPage uses for its own step transitions.
  const [advancedTo, setAdvancedTo] = useState<'forms' | 'submitted' | null>(null);

  let body: React.ReactNode;
  let title = 'Continue your onboarding';
  let subtitle = '';

  if (!token || isError) {
    title = 'Link no longer valid';
    body = (
      <div className="text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600">
          <AlertCircle className="h-8 w-8" />
        </div>
        <p className="text-sm text-slate-600">
          This link is invalid or has expired. Please contact Ancile for a new one.
        </p>
      </div>
    );
  } else if (isLoading || !info) {
    body = (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your onboarding…
      </div>
    );
  } else {
    subtitle = info.companyName ? `${info.clientName} · ${info.companyName}` : info.clientName;
    const effectiveStatus = advancedTo === 'forms' ? 'PENDING_FORMS' : advancedTo === 'submitted' ? 'PENDING_ACTIVATION' : info.status;

    switch (effectiveStatus) {
      case 'DRAFT':
        title = "You're almost set up";
        body = (
          <div className="text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-sky-50 text-sky-600">
              <Clock className="h-8 w-8" />
            </div>
            <p className="text-sm text-slate-600">
              Your onboarding is still being set up on our end. We&apos;ll email you again as soon as it&apos;s ready
              for payment.
            </p>
          </div>
        );
        break;

      case 'PENDING_PAYMENT':
        title = 'Complete your payment';
        body = (
          <PaymentStep
            customerId={info.customerId}
            onSubmit={async (paymentMethodId) => {
              try {
                await recordPayment({ customerId: info.customerId, paymentMethodId }).unwrap();
                setAdvancedTo('forms');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to record payment.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
          />
        );
        break;

      case 'PENDING_FORMS':
        title = 'A few more details';
        body = (
          <ProductInfoStep
            backendProductIds={info.backendProductIds}
            // Autofills tagged fields (CONTACT_EMAIL etc.) from what this
            // person already gave at Step 1 — previously omitted here (see
            // ProductInfoStep's own doc comment), which is exactly why
            // reopening the resume link showed every field blank.
            company={{
              companyMode: 'new',
              name: info.companyName,
              clientName: info.clientName,
              clientEmail: info.clientEmail ?? undefined,
              contactName: info.contactName ?? '',
              contactEmail: info.contactEmail ?? '',
              contactPhone: info.contactPhone ?? undefined,
            }}
            billing={{ billingEmail: info.billingEmail ?? '' }}
            onSubmit={async (formResponses) => {
              try {
                await submitForms({ customerId: info.customerId, formResponses }).unwrap();
                setAdvancedTo('submitted');
              } catch (err) {
                const parsed = parseApiError(err, 'Failed to save form responses.');
                dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
              }
            }}
          />
        );
        break;

      case 'PENDING_ACTIVATION':
        title = 'Thanks — almost there';
        body = (
          <div className="text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <p className="text-sm text-slate-600">
              Your details are under review. An Ancile team member will activate your account shortly.
            </p>
          </div>
        );
        break;

      case 'ACTIVE':
        title = 'Your account is active';
        body = (
          <div className="text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <p className="text-sm text-slate-600">There&apos;s nothing left to do — your account is already active.</p>
            <Button asChild className="mt-6">
              <Link to="/login">Go to Login</Link>
            </Button>
          </div>
        );
        break;

      default:
        body = null;
    }
  }

  return (
    <>
      <ExternalRegistrationChrome currentStep="complete" title={title} subtitle={subtitle}>
        {body}
      </ExternalRegistrationChrome>
      <ToastRegion />
    </>
  );
}
