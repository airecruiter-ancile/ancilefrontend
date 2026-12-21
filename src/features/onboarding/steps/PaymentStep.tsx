import { zodResolver } from '@hookform/resolvers/zod';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrencyExact } from '@/lib/format';
import { useResetScrollOnResize } from '@/lib/useResetScrollOnResize';
import { cn } from '@/lib/utils';
import { getStripePromise } from '@/lib/stripe';

import {
  useGetSavedPaymentMethodsQuery,
  useGuestCreateCustomerMutation,
  useGuestCreatePaymentIntentMutation,
  useLookupPaymentMethodsByEmailQuery,
} from '../api';
import { usePreviewExistingMethodPaymentMutation, type ExistingMethodPaymentQuote } from '../api';
import { achSchema, type AchFormInput } from '../schemas';
import type {
  CompanySection,
  PackageSection,
  PaymentSection,
  PaymentSubmitValues,
  SavedPaymentMethod,
} from '../types';
import { useIsFormValid } from '../useIsFormValid';

// ── Stripe singleton ───────────────────────────────────────────────────────────
const stripePromise = getStripePromise();

// ── Badge suppression ──────────────────────────────────────────────────────────
// Stripe injects a fixed-position "Powered by Stripe" badge iframe into <body>.
// Watch the DOM and hide it the moment it appears.
function useHideStripeBadge() {
  useEffect(() => {
    const hide = (node: Element) => {
      if (
        node instanceof HTMLIFrameElement &&
        (node.name?.includes('privateStripe') || node.src?.includes('stripe')) &&
        (node.style.position === 'fixed' || node.getAttribute('style')?.includes('fixed'))
      ) {
        (node as HTMLElement).style.setProperty('display', 'none', 'important');
      }
    };
    document.querySelectorAll('body > iframe').forEach(hide);
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((n) => {
          if (n instanceof Element) hide(n);
        });
      }
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);
}

// ── Tab config ─────────────────────────────────────────────────────────────────
// 2026-09-21 — the fresh-method grid is scoped to a genuinely NEW CLIENT
// only (`company.existingClientId === undefined`): every onboarding always
// checks Stripe for an existing saved card first (see ExistingMethodPanel
// below), and for an EXISTING, already-picked client (existingClientId set)
// that check is the only Payment UI ever shown — no fresh-entry fallback,
// even if nothing is found (a data/email mismatch to go fix, not a reason
// to silently spin up a parallel new card/subscription for someone who
// should already have one). A brand-new client has no existing Stripe
// presence to find, so once the check comes back empty, this grid is the
// fallback (see the render branch below).
//
// 2026-10-29 — this was previously keyed off `company.companyMode`
// ('existing' vs 'new' COMPANY), which conflated company-newness with
// client-newness: a brand-new client under an ALREADY-EXISTING company
// still needs this same fresh-entry fallback, and the Company step no
// longer even offers a "New Company" mode internally (every internal
// onboarding picks an existing company; `existingClientId` alone decides
// whether the CLIENT under it is new or already on file).
type ActiveTab = 'card' | 'ach' | 'link' | 'invoice';

const PAYMENT_TABS: { id: ActiveTab; label: string; desc: string; Icon: LucideIcon }[] = [
  { id: 'card',    label: 'Credit / Debit Card', desc: 'Visa, Mastercard, Amex',    Icon: CreditCard },
  { id: 'ach',     label: 'US Bank / ACH',        desc: 'Direct debit from account', Icon: Building2  },
  { id: 'link',    label: 'Payment Link',          desc: 'Email Stripe checkout link',Icon: Link2      },
  { id: 'invoice', label: 'Manual Invoice',        desc: 'Net 30 / offline billing',  Icon: FileText   },
];

// ── Method selector grid ───────────────────────────────────────────────────────
function TabSelector({
  active,
  onSelect,
}: {
  active: ActiveTab | null;
  onSelect: (t: ActiveTab) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {PAYMENT_TABS.map(({ id, label, desc, Icon }) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            className={cn(
              'flex items-start gap-3 rounded-lg border p-3 text-left transition-all',
              isActive
                ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500'
                : 'border-slate-200 bg-white hover:bg-slate-50',
            )}
          >
            <Icon
              className={cn(
                'mt-0.5 h-4 w-4 shrink-0',
                isActive ? 'text-indigo-600' : 'text-slate-400',
              )}
            />
            <div>
              <p
                className={cn(
                  'text-sm font-medium leading-tight',
                  isActive ? 'text-indigo-700' : 'text-slate-700',
                )}
              >
                {label}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">{desc}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ── Shared header (stripe brand + encryption badge) ────────────────────────────
function CardHeader() {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
      <span className="text-xl font-bold tracking-tight text-[#635bff]">stripe</span>
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
        256-bit Encrypted
      </div>
    </div>
  );
}

// ── Card form ──────────────────────────────────────────────────────────────────
// Guest-checkout (2026-09-07): this Stripe Customer was just created for this
// wizard session and can never have a pre-existing saved card — no picker, no
// "save this card?" confirmation (saving is mandatory here, not optional, since
// it's how the recurring subscription created at commit-time gets billed).
// Card payments carry a 3% processing surcharge (not ACH/Payment Link/Manual
// Invoice) — shown here so the client sees why the charged total is higher
// than the package price, rather than a silently-inflated amount.
/** An existing client's first payment: package subtotal, setup fee, card
 * fee, the account credit taken off, and the total due now. */
function CreditPaymentBreakdown({ quote }: { quote: ExistingMethodPaymentQuote }) {
  const money = (cents: number) => formatCurrencyExact(cents / 100);
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
      <div className="flex justify-between text-slate-600">
        <span>Package subtotal</span>
        <span className="tabular-nums">{money(quote.packageSubtotalCents)}</span>
      </div>
      {quote.setupFeeCents > 0 ? (
        <div className="flex justify-between text-slate-600">
          <span>Setup fee</span>
          <span className="tabular-nums">{money(quote.setupFeeCents)}</span>
        </div>
      ) : null}
      {quote.cardFeeCents > 0 ? (
        <div className="flex justify-between text-slate-600">
          <span>Card processing fee (3%)</span>
          <span className="tabular-nums">{money(quote.cardFeeCents)}</span>
        </div>
      ) : null}
      {quote.creditAppliedCents > 0 ? (
        <div className="flex justify-between font-medium text-emerald-700">
          <span>Applied account credit</span>
          <span className="tabular-nums">−{money(quote.creditAppliedCents)}</span>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold text-slate-900">
        <span>Total amount due now</span>
        <span className="tabular-nums">{money(quote.totalDueCents)}</span>
      </div>
      {quote.creditAppliedCents > 0 && quote.remainingCreditCents > 0 ? (
        <p className="pt-0.5 text-xs text-slate-500">
          {money(quote.remainingCreditCents)} of account credit stays available for later.
        </p>
      ) : null}
    </div>
  );
}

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

// Exported for PaymentStep.spec.tsx — CardForm's own useStripe()/
// useElements() calls make it directly renderable/mockable in isolation,
// unlike the rest of this file's heavier wizard-step/Elements-provider
// surface.
export function CardForm({
  onSubmit,
  onBack,
  stripeCustomerId,
  invoiceId,
  onFooterChange,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack?: () => void;
  stripeCustomerId: string;
  invoiceId: string;
  onFooterChange: (footer: ReactNode) => void;
}) {
  useHideStripeBadge();
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Charge succeeds here, but advancing the wizard is a separate, deliberate
  // action — the confirmed values are held until "Next" is clicked, rather
  // than auto-advancing the instant Stripe confirms, so the client sees the
  // success state before moving on.
  const [confirmedValues, setConfirmedValues] = useState<PaymentSubmitValues | null>(null);
  // "Next" now does real backend work (creates the real Client record and
  // records the payment) rather than a synchronous local-state update, so it
  // needs its own pending state — guards against a double-click firing the
  // sequence twice while the first call is still in flight.
  const [advancing, setAdvancing] = useState(false);

  const handleNext = async () => {
    if (!confirmedValues) return;
    setAdvancing(true);
    try {
      await onSubmit(confirmedValues);
    } finally {
      setAdvancing(false);
    }
  };

  // 2026-10-14 — collapsed from the old two-step confirmSetup (save the
  // card via a SetupIntent) + confirmCardPayment (charge it separately)
  // sequence into one confirmPayment() call: the card's own clientSecret
  // now comes from a real Stripe Invoice's own generated PaymentIntent
  // (StripeService.createCycleOneInvoice), so there's exactly one Stripe
  // object to confirm against — the same call both tokenizes/attaches the
  // entered card AND charges it, same as any normal PaymentElement
  // checkout. 3DS/SCA is still handled entirely inline by Stripe.js via
  // `redirect: 'if_required'` — the promise doesn't resolve until any
  // required challenge is fully settled (success or failure), exactly as
  // the old confirmCardPayment call already did.
  const handleSubmit = async () => {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    try {
      const { error: chargeError, paymentIntent: confirmedIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });
      // Already paid by an earlier click: Stripe refuses to confirm again but
      // returns the succeeded payment — carry on with it, never charge twice.
      const alreadyPaid =
        chargeError?.code === 'payment_intent_unexpected_state' &&
        chargeError.payment_intent?.status === 'succeeded'
          ? chargeError.payment_intent
          : null;
      if (chargeError && !alreadyPaid) {
        setError(`${chargeError.message ?? 'Payment failed.'} Please try again.`);
        return;
      }
      const paymentIntent = alreadyPaid ?? confirmedIntent;
      const pmId = typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : undefined;
      if (!pmId) {
        setError('Payment succeeded but no payment method was returned. Please contact support.');
        return;
      }
      setConfirmedValues({
        method: 'card',
        stripeCustomerId,
        paymentMethodId: pmId,
        stripeInvoiceId: invoiceId,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Footer lives outside this component's own scrollable body (rendered by
  // the parent, below the scroll container) — published up on every render
  // rather than returned inline, so it stays pinned in view instead of
  // scrolling away with the card fields/price breakdown above it. No Save
  // Draft here (2026-09-11): the client is mid-checkout, having just paid —
  // Save Draft only makes sense once past the point of actually completing a
  // transaction, so it's offered starting on the Forms step instead.
  const footer = confirmedValues ? (
    <div className="flex items-center justify-between">
      {onBack ? (
        // Disabled once the charge has actually gone through (not just while
        // `advancing`) — a card payment can't be undone by going back to
        // Billing, so Back is never a real option again after this point.
        <Button type="button" variant="outline" onClick={onBack} disabled>
          Back
        </Button>
      ) : (
        <span />
      )}
      <Button type="button" disabled={advancing} onClick={() => void handleNext()}>
        {advancing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Next
      </Button>
    </div>
  ) : (
    // No Back button here, deliberately — once the client is entering card
    // details, backing out mid-entry isn't offered; Back reappears once the
    // charge has actually gone through, above.
    <div className="flex justify-end">
      <Button type="button" onClick={() => void handleSubmit()} disabled={submitting || !stripe || !elements}>
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing…
          </>
        ) : (
          'Submit Payment'
        )}
      </Button>
    </div>
  );

  useLayoutEffect(() => {
    onFooterChange(footer);
    // footer is recomputed fresh every render (a new element each time,
    // never referentially equal to the last) — depending on it directly
    // would re-run this effect, and therefore call the parent's setState,
    // on every single render, looping forever. Depending on the actual
    // pieces of state the footer's content is derived from is what makes
    // this converge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmedValues, advancing, submitting, stripe, elements]);
  useLayoutEffect(() => () => onFooterChange(null), [onFooterChange]);

  if (confirmedValues) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Payment successful — click Next to continue.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PaymentElement
        options={{ layout: 'tabs', wallets: { link: 'never', applePay: 'never', googlePay: 'never' } }}
        // Stripe's own "card number is incomplete" message is set once, on a
        // failed submit attempt — it never clears itself as the user keeps
        // typing, so someone who clicked Pay too early and then finished
        // entering a valid card still saw the stale error sitting there.
        // Clearing on every keystroke/change lets it disappear the moment
        // the field becomes valid again, same as Stripe's own hosted
        // Checkout does.
        onChange={() => {
          if (error) setError(null);
        }}
      />

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}

// ── ACH / Bank Account form ────────────────────────────────────────────────────
const ACH_FORM_ID = 'onboarding-payment-ach-form';

function AchForm({
  initial,
  onSubmit,
  onBack,
  onFooterChange,
  onLiveChange,
}: {
  initial?: PaymentSection;
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
  onFooterChange: (footer: ReactNode) => void;
  /** Mirrors the form's live, not-yet-submitted field values into the
   * wizard's own `draft` state (debounced) — same purpose as
   * `CompanyStep.tsx`'s identical prop, see that file's own doc comment.
   * Applies here too (not just Company/Package/Billing) at the user's
   * explicit request — sessionStorage is tab-scoped and cleared on browser
   * close, the same exposure window a saved card already has elsewhere in
   * this app. */
  onLiveChange?: (values: PaymentSubmitValues) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<AchFormInput>({
    resolver: zodResolver(achSchema),
    defaultValues: {
      accountHolderName: initial?.method === 'ach' ? initial.accountHolderName ?? '' : '',
      routingNumber: initial?.method === 'ach' ? initial.routingNumber ?? '' : '',
      accountNumber: initial?.method === 'ach' ? initial.accountNumber ?? '' : '',
      accountType: initial?.method === 'ach' ? initial.accountType ?? 'checking' : 'checking',
    },
  });

  const { register, control, handleSubmit, setValue, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, achSchema);

  // Mirrors every live change (debounced) into the wizard's own local
  // crash/tab-close recovery snapshot — see CompanyStep.tsx's identical
  // effect for the full rationale.
  const liveValues = useWatch({ control });
  useEffect(() => {
    if (!onLiveChange) return;
    const timeout = window.setTimeout(() => {
      onLiveChange({ method: 'ach', ...(liveValues as AchFormInput) });
    }, 400);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveValues]);

  const handleFormSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    try {
      await onSubmit({ method: 'ach', ...values });
    } finally {
      setSubmitting(false);
    }
  });

  const footer = (
    <div className="flex justify-between">
      <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
        Back
      </Button>
      <Button type="submit" form={ACH_FORM_ID} disabled={submitting || !isFormValid}>
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing…
          </>
        ) : (
          'Submit Payment'
        )}
      </Button>
    </div>
  );

  useLayoutEffect(() => {
    onFooterChange(footer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitting, isFormValid]);
  useLayoutEffect(() => () => onFooterChange(null), [onFooterChange]);

  return (
    <form id={ACH_FORM_ID} onSubmit={handleFormSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="ach-holder">
          Account Holder Name <span className="text-red-500">*</span>
        </Label>
        <Input
          id="ach-holder"
          placeholder="Full legal name on account"
          {...register('accountHolderName')}
        />
        {errors.accountHolderName ? (
          <p className="text-xs font-medium text-destructive">{errors.accountHolderName.message}</p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="ach-routing">
            Routing Number <span className="text-red-500">*</span>
          </Label>
          <Input
            id="ach-routing"
            placeholder="9-digit ABA number"
            maxLength={9}
            {...register('routingNumber', {
              onChange: (e) => setValue('routingNumber', e.target.value.replace(/\D/g, '')),
            })}
          />
          {errors.routingNumber ? (
            <p className="text-xs font-medium text-destructive">{errors.routingNumber.message}</p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ach-account">
            Account Number <span className="text-red-500">*</span>
          </Label>
          <Input
            id="ach-account"
            placeholder="Account number"
            type="password"
            {...register('accountNumber', {
              onChange: (e) => setValue('accountNumber', e.target.value.replace(/\D/g, '')),
            })}
          />
          {errors.accountNumber ? (
            <p className="text-xs font-medium text-destructive">{errors.accountNumber.message}</p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <Label>Account Type</Label>
        <Controller
          name="accountType"
          control={control}
          render={({ field }) => (
            <div className="flex gap-3">
              {(['checking', 'savings'] as const).map((type) => (
                <label
                  key={type}
                  className={cn(
                    'flex flex-1 cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2.5 text-sm font-medium capitalize transition-all',
                    field.value === type
                      ? 'border-indigo-500 bg-indigo-50/50 text-indigo-700'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <input
                    type="radio"
                    name="ach-account-type"
                    value={type}
                    checked={field.value === type}
                    onChange={() => field.onChange(type)}
                    className="sr-only"
                  />
                  <span
                    className={cn(
                      'h-3.5 w-3.5 rounded-full border-2 transition-colors',
                      field.value === type
                        ? 'border-indigo-600 bg-indigo-600'
                        : 'border-slate-300 bg-white',
                    )}
                  />
                  {type}
                </label>
              ))}
            </div>
          )}
        />
      </div>
    </form>
  );
}

// ── Payment Link panel ─────────────────────────────────────────────────────────
// Carve-out (2026-09-07): the real Client/OnboardingRequest record is created
// right here, unlike Card/ACH — a client needs something real to pay against
// independently, later, so this can't defer to Step 5 like the others.
function LinkPanel({
  onCommitCarveOut,
  onBack,
  clientEmail,
  onFooterChange,
}: {
  onCommitCarveOut: (values: { method: 'stripe_link' }) => Promise<{ hostedInvoiceUrl?: string } | null>;
  onBack?: () => void;
  clientEmail?: string;
  onFooterChange: (footer: ReactNode) => void;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<{ hostedInvoiceUrl?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSend = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const res = await onCommitCarveOut({ method: 'stripe_link' });
      if (res) {
        setResult(res);
      } else {
        setError('Failed to send payment link. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const footer = (
    <div className="flex justify-between">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack} disabled={isLoading}>
          Back
        </Button>
      ) : (
        <span />
      )}
      <Button type="button" onClick={() => void handleSend()} disabled={isLoading || !!result}>
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Sending…
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            Send Payment Link
          </>
        )}
      </Button>
    </div>
  );

  useLayoutEffect(() => {
    onFooterChange(footer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, result]);
  useLayoutEffect(() => () => onFooterChange(null), [onFooterChange]);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-6 text-center">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100">
        <Link2 className="h-5 w-5 text-indigo-600" />
      </div>
      <p className="text-sm font-semibold text-slate-800">Send Stripe Checkout Link</p>
      <p className="mt-1 text-xs text-slate-500">
        A payment link will be emailed to{' '}
        <span className="font-medium text-slate-700">{clientEmail ?? 'the client'}</span>.
        They can pay securely via Stripe's hosted checkout page.
      </p>
      {result && (
        <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Link sent.{' '}
          {result.hostedInvoiceUrl ? (
            <a
              href={result.hostedInvoiceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-medium underline"
            >
              View invoice <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      )}
      {error && (
        <div className="mt-3 flex items-center justify-center gap-2 text-xs text-red-600">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}

// ── Manual invoice form ────────────────────────────────────────────────────────
const INVOICE_TERMS = [
  { value: 'due_on_receipt', label: 'Due on Receipt' },
  { value: 'net_15',         label: 'Net 15'          },
  { value: 'net_30',         label: 'Net 30'          },
  { value: 'net_60',         label: 'Net 60'          },
] as const;

// Carve-out (2026-09-07): same as LinkPanel — a real record is created right
// here, since staff need something real to reconcile a Manual Invoice against.
function InvoiceForm({
  onCommitCarveOut,
  onBack,
  onFooterChange,
}: {
  onCommitCarveOut: (values: { method: 'invoice'; terms: string; poNumber?: string }) => Promise<unknown>;
  onBack?: () => void;
  onFooterChange: (footer: ReactNode) => void;
}) {
  const [terms, setTerms] = useState<string>('net_30');
  const [poNumber, setPoNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onCommitCarveOut({ method: 'invoice', terms, poNumber: poNumber.trim() || undefined });
    } finally {
      setSubmitting(false);
    }
  };

  const footer = (
    <div className="flex justify-between">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
      ) : (
        <span />
      )}
      <Button type="button" onClick={() => void handleSubmit()} disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Processing…
          </>
        ) : (
          <>
            <FileText className="h-4 w-4" />
            Issue Invoice &amp; Proceed
          </>
        )}
      </Button>
    </div>
  );

  useLayoutEffect(() => {
    onFooterChange(footer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitting]);
  useLayoutEffect(() => () => onFooterChange(null), [onFooterChange]);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Payment Terms</Label>
        <div className="grid grid-cols-2 gap-2">
          {INVOICE_TERMS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setTerms(value)}
              className={cn(
                'rounded-lg border px-4 py-2.5 text-sm font-medium transition-all',
                terms === value
                  ? 'border-indigo-500 bg-indigo-50/50 text-indigo-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="po-number">
          PO Number{' '}
          <span className="text-xs font-normal text-slate-400">(optional)</span>
        </Label>
        <Input
          id="po-number"
          placeholder="e.g. PO-2024-0042"
          value={poNumber}
          onChange={(e) => setPoNumber(e.target.value)}
        />
      </div>
    </div>
  );
}

// ── Payment already recorded ────────────────────────────────────────────────────
// 2026-09-21 — Back navigation into Payment used to be blocked outright once
// payment was recorded (a one-way door), specifically to stop this exact
// scenario: re-entering would re-seed `selectedMethod` from the already-used
// method and re-mount its raw entry form (CardForm bootstraps a brand new
// guest Stripe customer + PaymentIntent every mount; LinkPanel/InvoiceForm
// would let "Send"/"Issue" fire a second time). Removing that one-way door
// (so Back works normally, like every other step) means this case has to be
// handled here instead: once a real record exists (`customerId` set), Payment
// is genuinely done — always show this read-only summary, never any entry
// form, regardless of which method was used or what `selectedMethod` holds.
const PAYMENT_METHOD_LABEL: Record<string, string> = {
  card: 'Credit / Debit Card',
  ach: 'US Bank / ACH',
  stripe_link: 'Payment Link',
  invoice: 'Manual Invoice',
  test_paid: 'Test payment',
};

function PaymentRecordedSummary({
  method,
  onContinue,
}: {
  method?: string;
  onContinue: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />
      <p className="text-sm font-medium text-slate-800">Thank you for the payment!</p>
      <p className="max-w-sm text-sm text-slate-500">
        {PAYMENT_METHOD_LABEL[method ?? ''] ?? 'Payment'} for this client has already been processed —
        there&apos;s nothing more to do on this step. Company, Package, and Billing are locked at this
        point, so there&apos;s nothing to go back to either.
      </p>
      <Button type="button" onClick={onContinue} className="mt-2">
        Continue
      </Button>
    </div>
  );
}

// ── Existing payment method panel ──────────────────────────────────────────────
// 2026-09-21 — every onboarding always checks Stripe for an existing saved
// card first (either via the already-committed customer's own record, or by
// email for a still-uncommitted new one) and this is the only Payment UI
// shown — no fresh-method grid to fall back to or switch into. Picking a
// saved card here only marks it as the customer's default
// (`recordOnboardingPayment`) — there is no backend support for charging a
// saved card immediately, unlike a brand-new card's upfront charge via
// Stripe Elements below. The actual charge happens automatically as the
// subscription's first invoice once Forms activates the customer.
function ExistingMethodPanel({
  methods,
  onUse,
  quoteFor,
  onSaveDraft,
  onContinue,
  onBack,
  paymentAlreadyRecorded = false,
}: {
  methods: SavedPaymentMethod[];
  onUse: (paymentMethodId: string) => void | Promise<void>;
  /** Existing client: "Use this card" first shows the first payment's
   * breakdown (account credit taken off) and asks to confirm; `onUse` then
   * takes the payment. Omitted: `onUse` runs straight away, as before. */
  quoteFor?: (paymentMethodId: string) => Promise<ExistingMethodPaymentQuote>;
  /** Not-yet-recorded case: nothing to save but the grid-level draft. */
  onSaveDraft?: () => void | Promise<void>;
  /** Already-recorded case: this is just a review of which card is on
   * file — "Use this card" re-confirms it (harmless, idempotent) and
   * advances same as Continue, but Continue lets the admin move on without
   * re-touching anything. Mutually exclusive with `onSaveDraft`. */
  onContinue?: () => void;
  /** Omitted entirely in the already-recorded case — Company/Package/Billing
   * are locked once payment is recorded, so there's nowhere for Back to
   * actually go; showing a button that can't do anything is worse than not
   * showing one. */
  onBack?: () => void;
  /** Swaps the actionable "pick a card" copy/buttons for a read-only
   * "Thank you for the payment" success view — the card is already in use,
   * so there's nothing left to pick. */
  paymentAlreadyRecorded?: boolean;
}) {
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [quoted, setQuoted] = useState<{ id: string; quote: ExistingMethodPaymentQuote } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);

  const handleUse = async (id: string) => {
    setSubmittingId(id);
    setQuoteError(null);
    try {
      if (quoteFor && quoted?.id !== id) {
        // First click: show what will be charged, with credit taken off.
        setQuoted({ id, quote: await quoteFor(id) });
        return;
      }
      await onUse(id);
    } catch (err) {
      setQuoteError(parseApiError(err, 'Could not work out the payment. Please try again.').message);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!onSaveDraft) return;
    setSavingDraft(true);
    try {
      await onSaveDraft();
    } finally {
      setSavingDraft(false);
    }
  };

  const busy = submittingId !== null || savingDraft;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {paymentAlreadyRecorded ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />
            <p className="text-sm font-medium text-slate-800">Thank you for the payment!</p>
            <p className="max-w-sm text-sm text-slate-500">
              Payment for this client has already been processed — there&apos;s nothing more to do on this
              step.
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {quoteFor
                ? "This client already has a payment method on file with Stripe. The first payment is taken from the one you choose, with any account credit taken off first — it's also used for renewals."
                : 'This client already has a payment method on file with Stripe. Selecting one marks it as the default — it will be charged automatically when the subscription is activated.'}
            </p>
            {methods.map((m) => (
              <div key={m.id} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CreditCard className="h-4 w-4 shrink-0 text-slate-400" />
                  <div>
                    <p className="text-sm font-medium capitalize text-slate-800">
                      {m.brand} •••• {m.last4}
                    </p>
                    <p className="text-xs text-slate-500">
                      Expires {String(m.expMonth).padStart(2, '0')}/{m.expYear}
                    </p>
                  </div>
                </div>
                {quoted?.id === m.id ? (
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setQuoted(null)}>
                    Cancel
                  </Button>
                ) : (
                  <Button type="button" size="sm" disabled={busy} onClick={() => void handleUse(m.id)}>
                    {submittingId === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Use this card
                  </Button>
                )}
              </div>
              {quoted?.id === m.id ? (
                <div className="space-y-3">
                  <CreditPaymentBreakdown quote={quoted.quote} />
                  {quoted.quote.totalDueCents === 0 ? (
                    <p className="text-xs text-emerald-700">
                      Fully covered by account credit — nothing will be charged now. The card stays on file for
                      future renewals.
                    </p>
                  ) : null}
                  <Button type="button" className="w-full" disabled={busy} onClick={() => void handleUse(m.id)}>
                    {submittingId === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {quoted.quote.totalDueCents === 0
                      ? 'Continue — covered by credit'
                      : `Pay ${formatCurrencyExact(quoted.quote.totalDueCents / 100)} & continue`}
                  </Button>
                </div>
              ) : null}
              </div>
            ))}
            {quoteError ? <p className="text-sm font-medium text-red-600">{quoteError}</p> : null}
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between border-t border-slate-100 pt-4">
        {onBack ? (
          <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {onContinue ? (
          <Button type="button" disabled={busy} onClick={onContinue}>
            Continue
          </Button>
        ) : onSaveDraft ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => void handleSaveDraft()}>
              {savingDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Draft
            </Button>
            {/* Disabled until a saved card is actually used — "Use this
                card" above both records the payment and advances the
                wizard itself, so this never needs to be clicked; it's here
                so Payment shows the same Back/Save Draft/Next shape every
                other step does. */}
            <Button type="button" disabled>
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ── PaymentStep (main export) ──────────────────────────────────────────────────
interface PaymentStepProps {
  initial?: PaymentSection;
  /** The real backend request/client id, once one exists (a resumed
   * request, or a Payment-Link/Manual-Invoice/Save-Draft carve-out earlier
   * in this same session) — used to check for a saved Stripe payment
   * method already on file. `null` for a brand-new, not-yet-committed
   * onboarding, which has no backend customer to check against yet. */
  customerId: string | null;
  /** Whether Payment has actually been completed for THIS request — not
   * the same thing as `customerId` being set. A `customerId` can exist
   * before payment ever happens now (the "add a subscription for an
   * existing client" path creates its OnboardingRequest eagerly, at
   * Company step), so `customerId` alone can no longer be used to infer
   * "payment already recorded" the way it safely could before. Comes from
   * the wizard's own `completedSteps` — the same flag that gates the
   * stepper's own clickability and gets set correctly either way (by a
   * genuine Payment-step submission, or by the `?resume=` hydration effect
   * reading the resumed request's real status). */
  paymentCompleted: boolean;
  company: CompanySection;
  pkg: PackageSection;
  clientEmail?: string;
  onSubmit: (values: PaymentSubmitValues) => void | Promise<void>;
  /** Marks a saved Stripe payment method as this customer's default. */
  onUseExistingMethod: (paymentMethodId: string) => Promise<void>;
  onCommitCarveOut: (
    values: { method: 'stripe_link' } | { method: 'invoice'; terms: string; poNumber?: string },
  ) => Promise<{ hostedInvoiceUrl?: string } | null>;
  /** Grid-level Save Draft — nothing to merge in yet (no method chosen), so
   * this just re-persists the wizard's current draft with no new payment
   * data, unlike every other step's onSaveDraft which takes form values. */
  onSaveDraft: () => Promise<void>;
  onBack: () => void;
  /** Advances past Payment without submitting anything — used only by the
   * "already recorded" summary (see PaymentRecordedSummary above), reached
   * by navigating back into a completed Payment step. */
  onContinue: () => void;
  /** Mirrors the ACH sub-form's live, not-yet-submitted field values into
   * the wizard's own `draft` state (debounced) — see `AchForm`'s own doc
   * comment. Card (tokenized via Stripe Elements, never touches this
   * component's own state) and Link/Invoice (one-shot carve-outs, nothing
   * to lose) have no equivalent — this only ever fires from the ACH tab. */
  onLiveChange?: (values: PaymentSubmitValues) => void;
}

/** Maps a PackageSelectionEntry.planType to the guest-checkout endpoint's billing-cycle enum. */
function planTypeToBillingCycle(planType: PackageSection['selections'][number]['planType']): 'WEEKLY' | 'MONTHLY' | 'ANNUAL' {
  if (planType === 'weekly') return 'WEEKLY';
  if (planType === 'annual') return 'ANNUAL';
  return 'MONTHLY';
}

/** A resumed Card/Link/Invoice selection has nothing left to replay (a
 * Stripe SetupIntent/PaymentIntent can't be resumed, and Link/Invoice are
 * one-shot carve-outs) — restoring those just re-opens the same tab instead
 * of the blank selection grid. 'test_paid' has no matching tab. */
function paymentMethodToTab(method: PaymentSection['method'] | undefined): ActiveTab | null {
  if (method === 'card' || method === 'ach' || method === 'invoice') return method;
  if (method === 'stripe_link') return 'link';
  return null;
}

export function PaymentStep({
  initial,
  customerId,
  paymentCompleted,
  company,
  pkg,
  clientEmail,
  onSubmit,
  onUseExistingMethod,
  onCommitCarveOut,
  onSaveDraft,
  onBack,
  onContinue,
  onLiveChange,
}: PaymentStepProps) {
  // null = nothing chosen yet (existing-card check, or the fresh-method
  // grid for a new client); a method = that method's form panel, exclusively
  // — never both on screen at once. Seeded from a resumed draft's
  // already-chosen method — but only for a genuinely new client. An
  // already-picked EXISTING client always forces back through the
  // existing-card check instead, even if a stale/earlier session had
  // already chosen a fresh method — an existing client should never land
  // on a raw entry form. Keyed off `existingClientId`, not `companyMode`
  // (2026-10-29 — see this file's own "Tab config" doc comment for why).
  const [selectedMethod, setSelectedMethod] = useState<ActiveTab | null>(() =>
    company.existingClientId !== undefined ? null : paymentMethodToTab(initial?.method),
  );
  const [savingGridDraft, setSavingGridDraft] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useResetScrollOnResize(scrollRef);

  // Payment has actually been completed for this request — NOT the same as
  // `!!customerId` (see the prop's own doc comment: the "existing client"
  // path sets customerId eagerly, well before Payment is ever reached).
  // Declared this early (not just near the render) so the CardForm
  // bootstrap effect below can also skip on it — otherwise it would
  // silently mint a fresh guest Stripe customer + PaymentIntent in the
  // background even while the UI shows the read-only summary instead of
  // CardForm.
  const paymentAlreadyRecorded = paymentCompleted;

  // A real, already-committed customer (resumed, or a carve-out earlier in
  // this session) may already have a saved Stripe card — checked directly
  // against its own record.
  const { data: savedByCustomerId = [], isFetching: byCustomerIdLoading } = useGetSavedPaymentMethodsQuery(
    { customerId: customerId ?? '' },
    { skip: !customerId },
  );
  // A brand-new, not-yet-committed client has no customerId yet to check
  // that way — looked up directly against Stripe by email instead (every
  // onboarding attempt gets this check, not just a resumed one), so the
  // same client re-entering their info is still recognized rather than
  // forced to enter a card Stripe already has on file for them.
  const { data: lookupByEmail, isFetching: byEmailLoading } = useLookupPaymentMethodsByEmailQuery(
    { email: clientEmail ?? '' },
    { skip: !!customerId || !clientEmail },
  );
  const savedMethods = customerId ? savedByCustomerId : (lookupByEmail?.methods ?? []);
  const savedMethodsLoading = customerId ? byCustomerIdLoading : byEmailLoading;
  // Only set by the email lookup (no customerId yet) — the new Client
  // created at commit time needs to be pointed at this same Stripe
  // customer, so the card it already has on file is what actually gets used.
  const foundStripeCustomerId = customerId ? undefined : lookupByEmail?.stripeCustomerId;

  const handleGridSaveDraft = async () => {
    setSavingGridDraft(true);
    try {
      await onSaveDraft();
    } finally {
      setSavingGridDraft(false);
    }
  };
  const [previewExistingMethodPayment] = usePreviewExistingMethodPaymentMutation();
  // An existing client's first payment, priced before it's taken — account
  // credit taken off (see ExistingMethodPanel's quote step).
  const quoteExistingMethod = customerId
    ? (paymentMethodId: string) =>
        previewExistingMethodPayment({
          customerId,
          paymentMethodId,
          selections: pkg.selections.map((s) => ({
            planId: s.planId,
            billingCycle: planTypeToBillingCycle(s.planType),
          })),
        }).unwrap()
    : undefined;
  const [guestCreateCustomer] = useGuestCreateCustomerMutation();
  const [guestCreatePaymentIntent] = useGuestCreatePaymentIntentMutation();
  const [stripeCustomerId, setStripeCustomerId] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState(false);
  // 2026-10-14 — backed by a real Stripe Invoice's own generated
  // PaymentIntent now (StripeService.createCycleOneInvoice), not a bare
  // PaymentIntent — same field name/shape the frontend already consumed,
  // so Elements mounts with THIS secret directly; there's exactly one
  // Stripe object to confirm against, so the separate SetupIntent
  // bootstrap/mount this used to need is gone (see CardForm).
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
  // Guards React 18 StrictMode's dev-only double-invoke of effects, which
  // would otherwise mint two guest Stripe Customers for one wizard session.
  const bootstrapStarted = useRef(false);
  // The active method's footer (Back/Submit/Next/etc.) — published up by
  // whichever form is currently mounted (each form's own useLayoutEffect
  // calls setFooter, and clears it via an unmount cleanup) so it renders
  // pinned below the scrollable body instead of scrolling away with it.
  const [footer, setFooter] = useState<ReactNode>(null);

  useEffect(() => {
    if (paymentAlreadyRecorded || selectedMethod !== 'card' || bootstrapStarted.current) return;
    bootstrapStarted.current = true;

    (async () => {
      // The Stripe Customer identifies the Client (the paying tenant), not
      // the Company or the primary contact — falls back to the contact's
      // own email only when the Client itself has none on file.
      const custRes = await guestCreateCustomer({
        name: company.clientName ?? company.name,
        email: company.clientEmail ?? company.contactEmail,
      }).unwrap();
      setStripeCustomerId(custRes.stripeCustomerId);
      const pi = await guestCreatePaymentIntent({
        stripeCustomerId: custRes.stripeCustomerId,
        selections: pkg.selections.map((s) => ({
          planId: s.planId,
          billingCycle: planTypeToBillingCycle(s.planType),
        })),
      }).unwrap();
      setPaymentClientSecret(pi.clientSecret);
      setInvoiceId(pi.invoiceId);
      setChargeRequired(pi.chargeRequired);
      setPriceBreakdown({
        baseCents: pi.baseCents,
        setupFeeCents: pi.setupFeeCents,
        surchargeCents: pi.surchargeCents,
      });
    })().catch(() => setBootstrapError(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMethod]);

  // While bootstrapping (before CardForm itself has mounted to publish its
  // own footer), no footer is shown at all — no Back button while Stripe is
  // still loading; "← Change Payment Method" above remains the only way out
  // of this state, including a failed bootstrap. Once ready, CardForm mounts
  // and its own layout effect takes over/overwrites this.
  useLayoutEffect(() => {
    if (selectedMethod !== 'card') return;
    if (bootstrapError || !stripeCustomerId || !paymentClientSecret) {
      setFooter(null);
    }
  }, [selectedMethod, bootstrapError, stripeCustomerId, paymentClientSecret]);

  const renderCardTab = () => {
    if (chargeRequired === false && stripeCustomerId) {
      // 2026-10-14 — a genuine $0 cycle-1 charge (free/test-priced plan, no
      // setup fee): nothing to confirm, so no Elements/CardForm at all — an
      // explicit Continue click, same as every other payment method in this
      // step, rather than auto-advancing.
      return (
        <div className="space-y-4">
          {priceBreakdown && <PriceBreakdown {...priceBreakdown} />}
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <p className="text-sm font-medium text-slate-800">No payment due for this plan.</p>
            <Button
              type="button"
              onClick={() =>
                onSubmit({
                  method: 'card',
                  stripeCustomerId,
                  paymentMethodId: undefined,
                  stripeInvoiceId: undefined,
                })
              }
            >
              Continue
            </Button>
          </div>
        </div>
      );
    }
    if (bootstrapError || !stripeCustomerId || !paymentClientSecret || !invoiceId) {
      return (
        <div className="flex h-32 items-center justify-center">
          {bootstrapError ? (
            <div className="flex items-center gap-2 text-sm text-red-600">
              <AlertCircle className="h-4 w-4" />
              Failed to initialise payment. Please go back and try again.
            </div>
          ) : (
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          )}
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {priceBreakdown && <PriceBreakdown {...priceBreakdown} />}
        <Elements stripe={stripePromise} options={{ clientSecret: paymentClientSecret, appearance: { theme: 'stripe' } }}>
          <CardForm
            onSubmit={onSubmit}
            onBack={onBack}
            stripeCustomerId={stripeCustomerId}
            invoiceId={invoiceId}
            onFooterChange={setFooter}
          />
        </Elements>
      </div>
    );
  };

  // Nothing chosen yet — always checking for an existing saved card first,
  // whether via an already-committed customerId or, for a still-uncommitted
  // new client, the email lookup above. Runs (and, if found, is shown)
  // regardless of `paymentAlreadyRecorded` too — an existing client's older,
  // still-active subscription can have a saved card independent of whether
  // THIS particular new subscription has recorded payment yet, so a
  // completed Payment step still shows which card is on file instead of a
  // bare "done" message. What happens when nothing's found and payment
  // ISN'T recorded yet depends on whether this is actually a new client: an
  // already-picked EXISTING client has no fresh-method fallback at all (see
  // noExistingMethodFoundExistingClient below) — "payment not found" shows
  // as-is, unchanged (2026-10-29, explicit decision — don't touch this
  // path); only a genuinely new client (no existingClientId picked) falls
  // through to the method grid. Already-recorded-but-nothing-found (e.g.
  // ACH) falls through to the plain PaymentRecordedSummary instead.
  const checkingExistingMethod = selectedMethod === null && savedMethodsLoading;
  const showExistingMethodPanel =
    selectedMethod === null && !savedMethodsLoading && savedMethods.length > 0;
  const noExistingMethodFoundNewClient =
    !paymentAlreadyRecorded &&
    selectedMethod === null &&
    !savedMethodsLoading &&
    savedMethods.length === 0 &&
    company.existingClientId === undefined;
  const noExistingMethodFoundExistingClient =
    !paymentAlreadyRecorded &&
    selectedMethod === null &&
    !savedMethodsLoading &&
    savedMethods.length === 0 &&
    company.existingClientId !== undefined;

  const handleUseExisting = async (paymentMethodId: string) => {
    if (customerId) {
      await onUseExistingMethod(paymentMethodId);
      return;
    }
    if (!foundStripeCustomerId) return;
    // Reuses the exact same commit path a fresh card charge would (creates
    // the new Client pointed at this same Stripe customer, records the
    // payment method as default) — see onCommitCardPayment's own doc
    // comment. No separate charge happens here; onSubmit's caller decides
    // that (today: none — the real charge lands on the subscription's first
    // invoice at activation).
    await onSubmit({ method: 'card', stripeCustomerId: foundStripeCustomerId, paymentMethodId });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {checkingExistingMethod ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : showExistingMethodPanel ? (
        <ExistingMethodPanel
          methods={savedMethods}
          onUse={handleUseExisting}
          quoteFor={paymentAlreadyRecorded ? undefined : quoteExistingMethod}
          onSaveDraft={paymentAlreadyRecorded ? undefined : handleGridSaveDraft}
          onContinue={paymentAlreadyRecorded ? onContinue : undefined}
          onBack={paymentAlreadyRecorded ? undefined : onBack}
          paymentAlreadyRecorded={paymentAlreadyRecorded}
        />
      ) : paymentAlreadyRecorded ? (
        <PaymentRecordedSummary method={initial?.method} onContinue={onContinue} />
      ) : noExistingMethodFoundExistingClient ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <div className="max-w-sm text-center">
              <CreditCard className="mx-auto mb-3 h-8 w-8 text-slate-300" aria-hidden />
              <p className="text-sm font-medium text-slate-700">No payment method on file</p>
              <p className="mt-1 text-sm text-slate-500">
                Stripe has no saved card for this client yet. Save a draft and come back once
                one has been added, or go back to double-check the details.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-between border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={onBack} disabled={savingGridDraft}>
              Back
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={savingGridDraft}
              onClick={() => void handleGridSaveDraft()}
            >
              {savingGridDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Draft
            </Button>
          </div>
        </div>
      ) : noExistingMethodFoundNewClient ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <TabSelector active={selectedMethod} onSelect={setSelectedMethod} />
          </div>
          <div className="flex shrink-0 items-center justify-between border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={onBack} disabled={savingGridDraft}>
              Back
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingGridDraft}
                onClick={() => void handleGridSaveDraft()}
              >
                {savingGridDraft ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save Draft
              </Button>
              <Button type="button" disabled title="Choose a payment method to continue">
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Header and footer stay fixed; only the middle (the method's own
           fields/price breakdown) scrolls — same fixed-header/fixed-footer/
           scrollable-middle pattern as every other wizard step, so the
           Back/Save Draft/Next row never scrolls out of view. */
        <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="shrink-0">
            <div className="border-b border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setSelectedMethod(null)}
                className="flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
                Change Payment Method
              </button>
            </div>
            <CardHeader />
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            {selectedMethod === 'card' && renderCardTab()}
            {selectedMethod === 'ach' && (
              <AchForm
                initial={initial}
                onSubmit={onSubmit}
                onBack={onBack}
                onFooterChange={setFooter}
                onLiveChange={onLiveChange}
              />
            )}
            {selectedMethod === 'link' && (
              <LinkPanel onCommitCarveOut={onCommitCarveOut} onBack={onBack} clientEmail={clientEmail} onFooterChange={setFooter} />
            )}
            {selectedMethod === 'invoice' && (
              <InvoiceForm onCommitCarveOut={onCommitCarveOut} onBack={onBack} onFooterChange={setFooter} />
            )}
          </div>

          <div className="shrink-0 border-t border-slate-100 px-5 py-4">{footer}</div>
        </div>
      )}
    </div>
  );
}

