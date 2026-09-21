import { zodResolver } from '@hookform/resolvers/zod';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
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
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import {
  useGetSavedPaymentMethodsQuery,
  useGuestCreateCustomerMutation,
  useGuestCreatePaymentIntentMutation,
  useGuestCreateSetupIntentMutation,
  useLookupPaymentMethodsByEmailQuery,
} from '../api';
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
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string);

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
type ActiveTab = 'card' | 'ach' | 'link' | 'invoice';

const PAYMENT_TABS: { id: ActiveTab; label: string; desc: string; Icon: LucideIcon }[] = [
  { id: 'card',    label: 'Credit / Debit Card', desc: 'Visa, Mastercard, Amex',    Icon: CreditCard },
  { id: 'ach',     label: 'US Bank / ACH',        desc: 'Direct debit from account', Icon: Building2  },
  { id: 'link',    label: 'Payment Link',          desc: 'Email Stripe checkout link',Icon: Link2      },
  { id: 'invoice', label: 'Manual Invoice',        desc: 'Net 30 / offline billing',  Icon: FileText   },
];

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

// ── Card form ──────────────────────────────────────────────────────────────────
// Guest-checkout (2026-09-07): this Stripe Customer was just created for this
// wizard session and can never have a pre-existing saved card — no picker, no
// "save this card?" confirmation (saving is mandatory here, not optional, since
// it's how the recurring subscription created at commit-time gets billed).
// Card payments carry a 3% processing surcharge (not ACH/Payment Link/Manual
// Invoice) — shown here so the client sees why the charged total is higher
// than the package price, rather than a silently-inflated amount.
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
        <span>{formatCurrency(baseCents / 100)}</span>
      </div>
      {setupFeeCents > 0 && (
        <div className="flex justify-between text-slate-600">
          <span>Setup fee</span>
          <span>{formatCurrency(setupFeeCents / 100)}</span>
        </div>
      )}
      <div className="flex justify-between text-slate-600">
        <span>Card processing fee (3%)</span>
        <span>{formatCurrency(surchargeCents / 100)}</span>
      </div>
      <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
        <span>Total</span>
        <span>{formatCurrency(totalCents / 100)}</span>
      </div>
    </div>
  );
}

function CardForm({
  onSubmit,
  onBack,
  stripeCustomerId,
  paymentClientSecret,
  onFooterChange,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack?: () => void;
  stripeCustomerId: string;
  paymentClientSecret: string;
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

  const handleSubmit = async () => {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    try {
      // Step 1: save the card via a SetupIntent — attaches to the guest
      // Customer independent of whether the charge below then succeeds, so a
      // declined charge doesn't force re-entering card details.
      const { error: setupError, setupIntent } = await stripe.confirmSetup({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });
      if (setupError) {
        setError(setupError.message ?? 'Could not save card. Please try again.');
        return;
      }
      const pmId = typeof setupIntent?.payment_method === 'string' ? setupIntent.payment_method : undefined;
      if (!pmId) {
        setError('Could not save card. Please try again.');
        return;
      }
      // Step 2: charge it.
      const { error: chargeError, paymentIntent } = await stripe.confirmCardPayment(paymentClientSecret, {
        payment_method: pmId,
      });
      if (chargeError) {
        setError(`${chargeError.message ?? 'Payment failed.'} Please try again.`);
        return;
      }
      const finalPmId = typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : pmId;
      setConfirmedValues({ method: 'card', stripeCustomerId, paymentMethodId: finalPmId });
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
        {advancing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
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
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
      <PaymentElement options={{ layout: 'tabs', wallets: { link: 'never', applePay: 'never', googlePay: 'never' } }} />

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
}: {
  initial?: PaymentSection;
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
  onFooterChange: (footer: ReactNode) => void;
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
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Sending…
          </>
        ) : (
          <>
            <Send className="mr-2 h-4 w-4" />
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
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Processing…
          </>
        ) : (
          <>
            <FileText className="mr-2 h-4 w-4" />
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

// ── Existing payment method panel ──────────────────────────────────────────────
// 2026-09-21 — a resumed/already-real client (one that already has a Stripe
// customer with a saved card on file, e.g. from a prior carve-out or a
// previous payment attempt) shouldn't be forced through the fresh-card grid
// again. Picking a saved card here only marks it as the customer's default
// (`recordOnboardingPayment`) — there is no backend support for charging a
// saved card immediately, unlike a brand-new card's upfront charge via
// Stripe Elements below. The actual charge happens automatically as the
// subscription's first invoice once Forms activates the customer.
function ExistingMethodPanel({
  methods,
  onUse,
  onUseDifferent,
  onSaveDraft,
  onBack,
}: {
  methods: SavedPaymentMethod[];
  onUse: (paymentMethodId: string) => void | Promise<void>;
  onUseDifferent: () => void;
  onSaveDraft: () => void | Promise<void>;
  onBack: () => void;
}) {
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const handleUse = async (id: string) => {
    setSubmittingId(id);
    try {
      await onUse(id);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleSaveDraft = async () => {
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
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        <p className="text-sm text-slate-600">
          This client already has a payment method on file with Stripe. Selecting one marks it as the
          default — it will be charged automatically when the subscription is activated.
        </p>
        {methods.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
          >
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
            <Button type="button" size="sm" disabled={busy} onClick={() => void handleUse(m.id)}>
              {submittingId === m.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Use this card
            </Button>
          </div>
        ))}
        <button
          type="button"
          onClick={onUseDifferent}
          disabled={busy}
          className="text-sm font-medium text-indigo-600 transition-colors hover:text-indigo-700 disabled:opacity-50"
        >
          Use a different payment method instead
        </button>
      </div>
      <div className="flex shrink-0 items-center justify-between border-t border-slate-100 pt-4">
        <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void handleSaveDraft()}>
          {savingDraft ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save Draft
        </Button>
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
}

/** Maps the wizard's PackageSection.planType to the guest-checkout endpoint's billing-cycle enum. */
function planTypeToBillingCycle(planType: PackageSection['planType']): 'WEEKLY' | 'MONTHLY' | 'ANNUAL' {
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
  company,
  pkg,
  clientEmail,
  onSubmit,
  onUseExistingMethod,
  onCommitCarveOut,
  onSaveDraft,
  onBack,
}: PaymentStepProps) {
  // null = the 4-card method-selection grid; a method = that method's form
  // panel, exclusively — never both on screen at once. Seeded from a resumed
  // draft's already-chosen method, if any.
  const [selectedMethod, setSelectedMethod] = useState<ActiveTab | null>(() => paymentMethodToTab(initial?.method));
  const [savingGridDraft, setSavingGridDraft] = useState(false);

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

  // Explicit escape hatch out of the existing-method panel, even when saved
  // cards exist — "Use a different payment method instead" below.
  const [useNewMethod, setUseNewMethod] = useState(false);

  const handleGridSaveDraft = async () => {
    setSavingGridDraft(true);
    try {
      await onSaveDraft();
    } finally {
      setSavingGridDraft(false);
    }
  };
  const [guestCreateCustomer] = useGuestCreateCustomerMutation();
  const [guestCreatePaymentIntent] = useGuestCreatePaymentIntentMutation();
  const [guestCreateSetupIntent] = useGuestCreateSetupIntentMutation();
  const [stripeCustomerId, setStripeCustomerId] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState(false);
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  const [priceBreakdown, setPriceBreakdown] = useState<{
    baseCents: number;
    setupFeeCents: number;
    surchargeCents: number;
  } | null>(null);
  // Elements is initialized with this (SetupIntent-mode) secret, not the
  // PaymentIntent's — a new card is saved via confirmSetup first, then
  // charged separately against paymentClientSecret via confirmCardPayment
  // (see CardForm), so a declined charge never loses the just-entered card.
  const [setupClientSecret, setSetupClientSecret] = useState<string | null>(null);
  // Guards React 18 StrictMode's dev-only double-invoke of effects, which
  // would otherwise mint two guest Stripe Customers for one wizard session.
  const bootstrapStarted = useRef(false);
  // The active method's footer (Back/Submit/Next/etc.) — published up by
  // whichever form is currently mounted (each form's own useLayoutEffect
  // calls setFooter, and clears it via an unmount cleanup) so it renders
  // pinned below the scrollable body instead of scrolling away with it.
  const [footer, setFooter] = useState<ReactNode>(null);

  useEffect(() => {
    if (selectedMethod !== 'card' || bootstrapStarted.current) return;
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
      const [pi, si] = await Promise.all([
        guestCreatePaymentIntent({
          stripeCustomerId: custRes.stripeCustomerId,
          planId: pkg.planId,
          billingCycle: planTypeToBillingCycle(pkg.planType),
        }).unwrap(),
        guestCreateSetupIntent({ stripeCustomerId: custRes.stripeCustomerId }).unwrap(),
      ]);
      setPaymentClientSecret(pi.clientSecret);
      setSetupClientSecret(si.clientSecret);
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
    if (bootstrapError || !stripeCustomerId || !paymentClientSecret || !setupClientSecret) {
      setFooter(null);
    }
  }, [selectedMethod, bootstrapError, stripeCustomerId, paymentClientSecret, setupClientSecret]);

  const renderCardTab = () => {
    if (bootstrapError || !stripeCustomerId || !paymentClientSecret || !setupClientSecret) {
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
        <Elements stripe={stripePromise} options={{ clientSecret: setupClientSecret, appearance: { theme: 'stripe' } }}>
          <CardForm
            onSubmit={onSubmit}
            onBack={onBack}
            stripeCustomerId={stripeCustomerId}
            paymentClientSecret={paymentClientSecret}
            onFooterChange={setFooter}
          />
        </Elements>
      </div>
    );
  };

  // Nothing chosen yet — check for/offer a saved card before falling back to
  // the fresh-method grid, whether via an already-committed customerId or,
  // for a still-uncommitted new client, the email lookup above.
  const canCheckExisting = !!customerId || !!clientEmail;
  const checkingExistingMethod = canCheckExisting && !useNewMethod && selectedMethod === null && savedMethodsLoading;
  const showExistingMethodPanel =
    canCheckExisting && !useNewMethod && selectedMethod === null && !savedMethodsLoading && savedMethods.length > 0;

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
          onUseDifferent={() => setUseNewMethod(true)}
          onSaveDraft={handleGridSaveDraft}
          onBack={onBack}
        />
      ) : selectedMethod === null ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="min-h-0 flex-1 overflow-y-auto">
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
                {savingGridDraft ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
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

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            {selectedMethod === 'card' && renderCardTab()}
            {selectedMethod === 'ach' && (
              <AchForm initial={initial} onSubmit={onSubmit} onBack={onBack} onFooterChange={setFooter} />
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

