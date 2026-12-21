import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { AlertCircle, ArrowLeft, Building2, CreditCard, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { formatCurrencyExact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { getStripePromise } from '@/lib/stripe';

import {
  useGuestCreateExternalCustomerMutation,
  useGuestCreateExternalPaymentIntentMutation,
} from '../api';
import { BillingCycleToBackend, type ExternalCompanyFormInput } from '../schemas';
import type { PackageSelection } from '../types';

const stripePromise = getStripePromise();

type PayMethod = 'card' | 'ach';

const PAY_METHODS: {
  id: PayMethod;
  label: string;
  hint: string;
  Icon: typeof CreditCard;
}[] = [
  { id: 'card', label: 'Card', hint: 'Includes a 3% card processing fee', Icon: CreditCard },
  { id: 'ach', label: 'Bank account (ACH)', hint: 'No card processing fee', Icon: Building2 },
];

/**
 * Deferred-until-payment-succeeds checkout (2026-09-15) — nothing has been
 * persisted yet at this point in `ExternalRegistrationPage.tsx`'s flow, so
 * there's no real customerId to bootstrap against. Mirrors the internal
 * onboarding wizard's own Card-tab bootstrap exactly: a guest Stripe
 * Customer is created and charged with no Client/OnboardingRequest row
 * behind it, and the resulting `stripeCustomerId`/`paymentMethodId` are
 * handed back to the page, which is what actually persists everything (see
 * ExternalRegistrationPage.tsx's Payment step `onSubmit`).
 *
 * `PaymentStep.tsx` (the real-`customerId` version) stays a separate
 * component — it's still needed by `ClientResumePage.tsx` for finishing
 * payment on an already-persisted `PENDING_PAYMENT` record reached via an
 * emailed resume link, which this guest flow never produces.
 */
interface GuestPaymentStepProps {
  company: ExternalCompanyFormInput;
  pkg: PackageSelection;
  // paymentMethodId/stripeInvoiceId genuinely absent (2026-10-14) for a $0
  // cycle-1 charge — nothing was confirmed since nothing was charged.
  onSubmit: (
    stripeCustomerId: string,
    paymentMethodId: string | undefined,
    stripeInvoiceId: string | undefined,
  ) => Promise<void>;
  onBack: () => void;
}

// Verbatim copy of the internal onboarding wizard's own PaymentStep.tsx
// PriceBreakdown (and this same file's PaymentStep.tsx sibling) — the
// backend's guest-checkout pricing already computes/returns
// baseCents/setupFeeCents/surchargeCents (3% card surcharge) the same way
// regardless of who calls it.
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
      {surchargeCents > 0 ? (
        <div className="flex justify-between text-slate-600">
          <span>Card processing fee (3%)</span>
          <span className="tabular-nums">{formatCurrencyExact(surchargeCents / 100)}</span>
        </div>
      ) : (
        <div className="flex justify-between text-slate-600">
          <span>Card processing fee</span>
          <span>Not charged for bank payment</span>
        </div>
      )}
      <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
        <span>Total</span>
        <span className="tabular-nums">{formatCurrencyExact(totalCents / 100)}</span>
      </div>
    </div>
  );
}

export function GuestPaymentStep({ company, pkg, onSubmit, onBack }: GuestPaymentStepProps) {
  const [guestCreateCustomer, { error: customerError }] = useGuestCreateExternalCustomerMutation();
  const [guestCreateIntent, { error: intentError }] = useGuestCreateExternalPaymentIntentMutation();

  const [stripeCustomerId, setStripeCustomerId] = useState<string | null>(null);
  // 2026-10-14 — backed by a real Stripe Invoice's own generated
  // PaymentIntent now (StripeService.createCycleOneInvoice), not a bare
  // PaymentIntent — Elements mounts with THIS secret directly; there's
  // exactly one Stripe object to confirm against, so the separate
  // SetupIntent bootstrap/mount this used to need is gone (see CardForm).
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  // Set once bootstrap resolves — distinguishes "still loading" (null) from
  // a genuine $0 cycle-1 charge (false, 2026-10-14) from a real charge
  // (true, mounts Elements/CardForm as before).
  const [chargeRequired, setChargeRequired] = useState<boolean | null>(null);
  const [priceBreakdown, setPriceBreakdown] = useState<{
    baseCents: number;
    setupFeeCents: number;
    surchargeCents: number;
  } | null>(null);
  // Guards against this effect's body (guest-Customer + PaymentIntent +
  // SetupIntent creation) ever running twice for one mount — React 18
  // StrictMode's dev-only double-invoke, or any other remount of this step
  // (e.g. the registrant navigating back then forward again before the
  // first bootstrap resolves), would otherwise mint a second real,
  // separately-billable Stripe PaymentIntent for the exact same checkout
  // attempt (confirmed live in Stripe's own dashboard: 3 PaymentIntents for
  // one registration, 2 stuck Incomplete). Mirrors the internal onboarding
  // wizard's own PaymentStep.tsx `bootstrapStarted` ref exactly — this
  // component was missing the equivalent guard. The pre-existing `cancelled`
  // flag below only ever suppressed the resulting setState calls, never the
  // network calls themselves, so it did nothing to prevent the duplicate
  // Stripe objects.
  const bootstrapStarted = useRef(false);
  // 2026-11-04 — Card or US bank account (ACH). Each method gets its own
  // cycle-1 invoice (ACH has no 3% card fee, so the totals differ, and the
  // invoice only accepts that one method); switching voids the previous one.
  const [method, setMethod] = useState<PayMethod>('card');
  const [switching, setSwitching] = useState(false);

  const selectionsArg = () =>
    (pkg.selections ?? []).map((s) => ({
      planId: s.packageId,
      billingCycle: BillingCycleToBackend[s.billingCycle],
    }));

  const applyIntent = (pi: {
    clientSecret: string | null;
    invoiceId: string | null;
    chargeRequired: boolean;
    baseCents: number;
    setupFeeCents: number;
    surchargeCents: number;
  }) => {
    setPaymentClientSecret(pi.clientSecret);
    setInvoiceId(pi.invoiceId);
    setChargeRequired(pi.chargeRequired);
    setPriceBreakdown({
      baseCents: pi.baseCents,
      setupFeeCents: pi.setupFeeCents,
      surchargeCents: pi.surchargeCents,
    });
  };

  const switchMethod = async (next: PayMethod) => {
    if (next === method || !stripeCustomerId || switching) return;
    setSwitching(true);
    try {
      const pi = await guestCreateIntent({
        stripeCustomerId,
        selections: selectionsArg(),
        paymentMethodType: next,
        ...(invoiceId && { replacesInvoiceId: invoiceId }),
      }).unwrap();
      setMethod(next);
      applyIntent(pi);
    } catch {
      // surfaced below via intentError
    } finally {
      setSwitching(false);
    }
  };

  useEffect(() => {
    // `bootstrapStarted` alone already guarantees the real, billable Stripe
    // calls below never fire twice — that's the actual duplicate-charge
    // fix. A `cancelled` flag checked *between* awaits is the wrong tool on
    // top of it: React 18 StrictMode's dev-only mount→cleanup→remount runs
    // this effect's cleanup once synchronously, which used to flip
    // `cancelled` true while the guest-customer call was still in flight —
    // by the time it resolved, the `if (cancelled) return` below aborted
    // the chain right there, before guestCreateIntent/guestCreateSetupIntent
    // were ever called. The guard ref survives that synthetic remount (it's
    // the same component instance), so the real (second) mount's effect saw
    // `bootstrapStarted.current` already true and skipped starting a fresh
    // attempt — the net effect, confirmed live, was this step hanging on
    // its loading spinner forever in dev, with neither network call ever
    // leaving the browser and no error surfaced anywhere. Letting the one
    // real bootstrap run to completion regardless of a later cleanup (and
    // simply not calling React state setters from an unmounted component is
    // harmless — React only warns about that pre-18) fixes it; the
    // mutations themselves staying singular is what `bootstrapStarted` is
    // already responsible for.
    if (bootstrapStarted.current) return;
    bootstrapStarted.current = true;
    (async () => {
      try {
        const cust = await guestCreateCustomer({
          name: company.clientName ?? company.name ?? company.contactName,
          email: company.clientEmail ?? company.contactEmail,
        }).unwrap();
        setStripeCustomerId(cust.stripeCustomerId);

        const pi = await guestCreateIntent({
          stripeCustomerId: cust.stripeCustomerId,
          selections: selectionsArg(),
          paymentMethodType: 'card',
        }).unwrap();
        applyIntent(pi);
      } catch {
        // surfaced below via customerError/intentError
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bootstraps once per mount off the draft snapshot passed in
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-primary sm:text-xs">Payment details</p>
        <h2 className="client-ops-heading mt-1 text-lg font-bold text-foreground sm:text-2xl">Complete your payment</h2>
        <p className="mt-1 text-[13px] text-muted-foreground sm:text-sm">
          Pay by card, or by bank account (ACH) with no card processing fee. Your renewals are
          paid the same way.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-dashed border-slate-300">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-3 py-2 sm:px-5 sm:py-3">
          <span className="text-xl font-bold tracking-tight text-[#635bff]">stripe</span>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-5">
          {chargeRequired === false && stripeCustomerId ? (
            // 2026-10-14 — a genuine $0 cycle-1 charge (free/test-priced
            // plan, no setup fee): nothing to confirm, so no Elements/
            // CardForm at all — an explicit Continue click, same as every
            // other payment method in this flow, rather than auto-advancing.
            <div className="space-y-4">
              {priceBreakdown && <PriceBreakdown {...priceBreakdown} />}
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <p className="text-sm font-medium text-slate-800">No payment due for this plan.</p>
                <Button
                  type="button"
                  onClick={() => onSubmit(stripeCustomerId, undefined, undefined)}
                >
                  Continue
                </Button>
              </div>
            </div>
          ) : !paymentClientSecret || !invoiceId || !stripeCustomerId ? (
            <div className="flex h-32 items-center justify-center">
              {customerError || intentError ? (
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
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment method">
                {PAY_METHODS.map(({ id, label, hint, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={method === id}
                    disabled={switching}
                    onClick={() => void switchMethod(id)}
                    className={cn(
                      'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors',
                      method === id
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                    )}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex flex-col">
                      <span className="font-medium">{label}</span>
                      <span className="text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              {switching ? (
                <div className="flex h-24 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                </div>
              ) : (
                <Elements
                  key={paymentClientSecret}
                  stripe={stripePromise}
                  options={{ clientSecret: paymentClientSecret, appearance: { theme: 'stripe' } }}
                >
                  <CardForm
                    method={method}
                    onSubmit={(paymentMethodId) => onSubmit(stripeCustomerId, paymentMethodId, invoiceId)}
                  />
                </Elements>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        🔒 Card and bank details are processed securely by Stripe. Ancile does not store your payment information.
      </div>

      <div className="flex justify-start pt-1">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>
      </div>
    </div>
  );
}

function CardForm({
  method,
  onSubmit,
}: {
  method: PayMethod;
  onSubmit: (paymentMethodId: string) => Promise<void>;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 2026-10-14 — collapsed from the old two-step confirmSetup (save the
  // card via a SetupIntent) + confirmCardPayment (charge it separately,
  // retriable against the same saved card) sequence into one
  // confirmPayment() call: the card's own clientSecret now comes from a
  // real Stripe Invoice's own generated PaymentIntent
  // (StripeService.createCycleOneInvoice), so there's exactly one Stripe
  // object to confirm against. A failed attempt can simply be retried
  // against the same still-open invoice PaymentIntent — there's no
  // separately-saved card to remember across a retry anymore. 3DS/SCA is
  // still handled entirely inline by Stripe.js via `redirect: 'if_required'`.
  // Set once the charge has gone through. If finishing the registration
  // afterwards fails, "Pay & Continue" retries only that step — the invoice's
  // PaymentIntent has already succeeded and can't be confirmed (or charged)
  // a second time.
  const [paidPmId, setPaidPmId] = useState<string | null>(null);
  // Stripe draws the card / bank fields itself; until it does (or if it
  // can't, e.g. a publishable key from another Stripe account than the
  // invoice's) the box would otherwise just stay empty.
  const [formReady, setFormReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (paidPmId) {
      setSubmitting(true);
      setError(null);
      try {
        await onSubmit(paidPmId);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: chargeError, paymentIntent: confirmedIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });
      // Already paid by an earlier click (e.g. the page lost track of it):
      // Stripe refuses to confirm again but returns the succeeded payment.
      const alreadyPaid =
        chargeError?.code === 'payment_intent_unexpected_state' &&
        chargeError.payment_intent?.status === 'succeeded'
          ? chargeError.payment_intent
          : null;
      if (chargeError && !alreadyPaid) {
        setError(chargeError.message ?? 'Payment failed. Please try again.');
        return;
      }
      const paymentIntent = alreadyPaid ?? confirmedIntent;
      // A card is charged on the spot (`succeeded`). A bank debit (ACH) is
      // authorized now and settles in a few business days (`processing`),
      // or waits for the two small verification deposits when the bank
      // couldn't be verified instantly (`requires_action`) — both are a
      // completed checkout from the client's side.
      const accepted =
        paymentIntent?.status === 'succeeded' ||
        (method === 'ach' &&
          (paymentIntent?.status === 'processing' || paymentIntent?.status === 'requires_action'));
      if (!accepted) {
        setError('The payment was not completed. Please try again.');
        return;
      }
      const pmId = typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : undefined;
      if (!pmId) {
        setError('Payment succeeded but no payment method was returned. Please contact support.');
        return;
      }
      setPaidPmId(pmId);
      await onSubmit(pmId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {!formReady && !loadError ? (
        <div className="flex h-24 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : null}
      {loadError ? (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The payment form could not be loaded. Please refresh the page and try again, or contact
            your account team if it keeps happening.
          </span>
        </div>
      ) : null}
      <PaymentElement
        onReady={() => setFormReady(true)}
        onLoadError={(event) => setLoadError(event.error.message ?? 'load error')}
        // `terms.usBankAccount: 'always'` — the NACHA debit authorization
        // (mandate) text is always shown for a bank account, never hidden.
        options={{
          layout: 'tabs',
          wallets: { link: 'never', applePay: 'never', googlePay: 'never' },
          terms: { usBankAccount: 'always' },
        }}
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

      {paidPmId && !submitting ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Your payment has been received — you won&apos;t be charged again. Click &quot;Finish registration&quot; to
          complete your registration.
        </div>
      ) : null}

      <div className="flex justify-end">
        <Button
          type="button"
          onClick={handleSubmit}
          disabled={submitting || !stripe || !elements || (!paidPmId && (!formReady || loadError !== null))}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" />
              {paidPmId
                ? 'Finish registration'
                : method === 'ach'
                  ? 'Authorize bank payment & Continue'
                  : 'Pay & Continue'}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
