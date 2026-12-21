import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { AlertCircle, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatCurrencyExact } from '@/lib/format';
import { getStripePromise } from '@/lib/stripe';

import { useCreateExternalPaymentIntentMutation, useCreateExternalSetupIntentMutation } from '../api';

const stripePromise = getStripePromise();

/** Real-`customerId` payment step — used only by `ClientResumePage.tsx` to
 * finish paying on an already-persisted `PENDING_PAYMENT` record reached via
 * an emailed resume link. `ExternalRegistrationPage.tsx`'s own fresh
 * registration flow uses `GuestPaymentStep.tsx` instead (2026-09-15): no
 * Client/OnboardingRequest row exists yet at that point in the deferred
 * flow, so there's no customerId to key off there. */
interface PaymentStepProps {
  customerId: string;
  onSubmit: (paymentMethodId?: string) => Promise<void>;
  /** Omitted by the client-resume flow, which isn't a wizard — there's no
   * previous step to go back to there. */
  onBack?: () => void;
}

// 2026-09-15 — same 3% card-processing surcharge breakdown as the internal
// onboarding wizard's own PaymentStep.tsx (verbatim copy) — the backend's
// OnboardingService.createPaymentIntent already computes and returns
// baseCents/setupFeeCents/surchargeCents regardless of who calls it, this
// was just never surfaced on the external side.
function PriceBreakdown({
  baseCents,
  setupFeeCents,
  surchargeCents,
}: {
  baseCents: number;
  setupFeeCents: number;
  surchargeCents: number;
}) {
  const totalCents = baseCents + setupFeeCents + surchargeCents;
  return (
    <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
      <div className="flex justify-between text-slate-600">
        <span>Package price</span>
        <span className="tabular-nums">{formatCurrencyExact(baseCents / 100)}</span>
      </div>
      {setupFeeCents > 0 && (
        <div className="flex justify-between text-slate-600">
          <span>Setup fee</span>
          <span className="tabular-nums">{formatCurrencyExact(setupFeeCents / 100)}</span>
        </div>
      )}
      <div className="flex justify-between text-slate-600">
        <span>Card processing fee (3%)</span>
        <span className="tabular-nums">{formatCurrencyExact(surchargeCents / 100)}</span>
      </div>
      <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
        <span>Total</span>
        <span className="tabular-nums">{formatCurrencyExact(totalCents / 100)}</span>
      </div>
    </div>
  );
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
  const [priceBreakdown, setPriceBreakdown] = useState<{
    baseCents: number;
    setupFeeCents: number;
    surchargeCents: number;
  } | null>(null);

  useEffect(() => {
    createIntent({ customerId })
      .unwrap()
      .then((res) => {
        setPaymentClientSecret(res.clientSecret);
        setPriceBreakdown({
          baseCents: res.baseCents,
          setupFeeCents: res.setupFeeCents,
          surchargeCents: res.surchargeCents,
        });
      })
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
            <div className="space-y-4">
              {priceBreakdown && <PriceBreakdown {...priceBreakdown} />}
              <Elements stripe={stripePromise} options={{ clientSecret: setupClientSecret, appearance: { theme: 'stripe' } }}>
                <CardForm onSubmit={onSubmit} paymentClientSecret={paymentClientSecret} />
              </Elements>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        🔒 Card details are processed securely by Stripe. Ancile does not store your payment information.
      </div>

      {onBack ? (
        <div className="flex justify-start pt-1">
          <Button type="button" variant="outline" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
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
      <PaymentElement
        options={{ layout: 'tabs', wallets: { link: 'never', applePay: 'never', googlePay: 'never' } }}
        // Stripe's own "card number is incomplete" message is set once, on a
        // failed submit attempt — it never clears itself as the registrant
        // keeps typing, so a user who clicked Pay too early and then
        // finished entering a valid card still saw the stale error sitting
        // there. Clearing on every keystroke/change lets it disappear the
        // moment the field becomes valid again, same as Stripe's own hosted
        // Checkout does.
        onChange={() => {
          if (error) setError(null);
        }}
      />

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
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" />
              Pay &amp; Continue
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
