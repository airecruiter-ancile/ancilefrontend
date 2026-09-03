import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { AlertCircle, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';

import { useCreateExternalPaymentIntentMutation } from '../api';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string);

interface PaymentStepProps {
  customerId: string;
  onSubmit: (paymentMethodId?: string) => Promise<void>;
  onBack: () => void;
}

export function PaymentStep({ customerId, onSubmit, onBack }: PaymentStepProps) {
  const [createIntent, { isLoading: isCreatingIntent, error: intentError }] = useCreateExternalPaymentIntentMutation();
  const [clientSecret, setClientSecret] = useState<string | null>(null);

  useEffect(() => {
    createIntent({ customerId })
      .unwrap()
      .then((res) => setClientSecret(res.clientSecret))
      .catch(() => {});
  }, [customerId, createIntent]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-dashed border-slate-300">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <span className="text-xl font-bold tracking-tight text-[#635bff]">stripe</span>
        </div>
        <div className="px-5 py-5">
          {isCreatingIntent || !clientSecret ? (
            <div className="flex h-32 items-center justify-center">
              {intentError ? (
                <div className="flex items-center gap-2 text-sm text-red-600">
                  <AlertCircle className="h-4 w-4" />
                  Failed to initialise payment. Please go back and try again.
                </div>
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              )}
            </div>
          ) : (
            <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: 'stripe' } }}>
              <CardForm onSubmit={onSubmit} />
            </Elements>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        🔒 Card details are processed securely by Stripe. Ancile does not store your payment information.
      </div>

      <div className="flex justify-start pt-1">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
      </div>
    </div>
  );
}

function CardForm({ onSubmit }: { onSubmit: (paymentMethodId?: string) => Promise<void> }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });
      if (stripeError) {
        setError(stripeError.message ?? 'Payment failed. Please try again.');
        return;
      }
      const paymentMethodId =
        typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : undefined;
      await onSubmit(paymentMethodId);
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
