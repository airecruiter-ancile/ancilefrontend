import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { AlertCircle, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';

import { useCreateExternalPaymentIntentMutation, useCreateExternalSetupIntentMutation } from '../api';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string);

interface PaymentStepProps {
  customerId: string;
  onSubmit: (paymentMethodId?: string) => Promise<void>;
  /** Omitted by the client-resume flow, which isn't a wizard — there's no
   * previous step to go back to there. */
  onBack?: () => void;
}

export function PaymentStep({ customerId, onSubmit, onBack }: PaymentStepProps) {
  const [createIntent, { isLoading: isCreatingIntent, error: intentError }] = useCreateExternalPaymentIntentMutation();
  const [createSetupIntent, { isLoading: isCreatingSetupIntent, error: setupIntentError }] =
    useCreateExternalSetupIntentMutation();
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  // Elements mounts with this (SetupIntent-mode) secret — the card is saved
  // via confirmSetup first, then charged separately against
  // paymentClientSecret, so a declined charge never loses the entered card.
  const [setupClientSecret, setSetupClientSecret] = useState<string | null>(null);

  useEffect(() => {
    createIntent({ customerId })
      .unwrap()
      .then((res) => setPaymentClientSecret(res.clientSecret))
      .catch(() => {});
    createSetupIntent({ customerId })
      .unwrap()
      .then((res) => setSetupClientSecret(res.clientSecret))
      .catch(() => {});
  }, [customerId, createIntent, createSetupIntent]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-dashed border-slate-300">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <span className="text-xl font-bold tracking-tight text-[#635bff]">stripe</span>
        </div>
        <div className="px-5 py-5">
          {isCreatingIntent || isCreatingSetupIntent || !paymentClientSecret || !setupClientSecret ? (
            <div className="flex h-32 items-center justify-center">
              {intentError || setupIntentError ? (
                <div className="flex items-center gap-2 text-sm text-red-600">
                  <AlertCircle className="h-4 w-4" />
                  Failed to initialise payment. Please go back and try again.
                </div>
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              )}
            </div>
          ) : (
            <Elements stripe={stripePromise} options={{ clientSecret: setupClientSecret, appearance: { theme: 'stripe' } }}>
              <CardForm onSubmit={onSubmit} paymentClientSecret={paymentClientSecret} />
            </Elements>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        🔒 Card details are processed securely by Stripe. Ancile does not store your payment information.
      </div>

      {onBack ? (
        <div className="flex justify-start pt-1">
          <Button type="button" variant="outline" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function CardForm({
  onSubmit,
  paymentClientSecret,
}: {
  onSubmit: (paymentMethodId?: string) => Promise<void>;
  paymentClientSecret: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once the card is saved via SetupIntent — kept across a failed charge
  // so a retry click re-charges the same already-saved card instead of
  // re-running confirmSetup (a SetupIntent can only be confirmed once).
  const [savedPmId, setSavedPmId] = useState<string | null>(null);

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      let pmId = savedPmId;
      if (!pmId) {
        if (!stripe || !elements) return;
        const { error: setupError, setupIntent } = await stripe.confirmSetup({
          elements,
          confirmParams: { return_url: window.location.href },
          redirect: 'if_required',
        });
        if (setupError) {
          setError(setupError.message ?? 'Could not save card. Please try again.');
          return;
        }
        pmId = typeof setupIntent?.payment_method === 'string' ? setupIntent.payment_method : null;
        if (!pmId) {
          setError('Could not save card. Please try again.');
          return;
        }
        setSavedPmId(pmId);
      }

      if (!stripe) return;
      const { error: chargeError, paymentIntent } = await stripe.confirmCardPayment(paymentClientSecret, {
        payment_method: pmId,
      });
      if (chargeError) {
        setError(`${chargeError.message ?? 'Payment failed.'} Your card has been saved — click Pay to try again.`);
        return;
      }
      const finalPmId = typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : pmId;
      await onSubmit(finalPmId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PaymentElement options={{ layout: 'tabs', wallets: { link: 'never', applePay: 'never', googlePay: 'never' } }} />

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="flex justify-end">
        <Button type="button" onClick={handleSubmit} disabled={submitting || !stripe || !elements}>
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Processing…
            </>
          ) : (
            <>
              <ShieldCheck className="mr-2 h-4 w-4" />
              Pay &amp; Continue
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
