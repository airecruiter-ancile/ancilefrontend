import { zodResolver } from '@hookform/resolvers/zod';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import {
  AlertCircle,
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
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import {
  useCreatePaymentIntentMutation,
  useCreateSetupIntentMutation,
  useGetSavedPaymentMethodsQuery,
  useSendPaymentLinkMutation,
} from '../api';
import { achSchema, type AchFormInput } from '../schemas';
import type { PaymentSection, PaymentSubmitValues, SavedPaymentMethod } from '../types';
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

// ── Tab selector ───────────────────────────────────────────────────────────────
function TabSelector({
  active,
  onSelect,
}: {
  active: ActiveTab;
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

// ── Saved-card picker ──────────────────────────────────────────────────────────
const BRAND_LABELS: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'Amex',
  discover: 'Discover',
  jcb: 'JCB',
  unionpay: 'UnionPay',
  diners: 'Diners',
};

function SavedCardPicker({
  cards,
  selectedId,
  onSelect,
  onUseNew,
}: {
  cards: SavedPaymentMethod[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUseNew: () => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saved cards</p>
      <div className="space-y-2">
        {cards.map((card) => {
          const isSelected = card.id === selectedId;
          const expStr = `${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelect(card.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left transition-all',
                isSelected
                  ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500'
                  : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                  isSelected ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300 bg-white',
                )}
              >
                {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
              <CreditCard className={cn('h-4 w-4 shrink-0', isSelected ? 'text-indigo-500' : 'text-slate-400')} />
              <span className="flex-1 text-sm font-medium text-slate-800">
                {BRAND_LABELS[card.brand] ?? card.brand} •••• {card.last4}
              </span>
              <span className="text-xs text-slate-500">{expStr}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onUseNew}
        className="mt-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
      >
        Enter a different card →
      </button>
    </div>
  );
}

// ── Skeleton for saved-card loading state ──────────────────────────────────────
function SavedCardSkeleton() {
  return (
    <div className="space-y-2">
      <div className="h-3 w-20 animate-pulse rounded bg-slate-200" />
      {[0, 1].map((i) => (
        <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}

// ── Card form ──────────────────────────────────────────────────────────────────
function CardForm({
  onSubmit,
  onBack,
  customerId,
  paymentClientSecret,
  clientName,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
  customerId?: string;
  paymentClientSecret: string;
  clientName?: string;
}) {
  useHideStripeBadge();
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useNewCard, setUseNewCard] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  // Set once a new card's SetupIntent confirms (attached to the Customer),
  // independent of whether the charge below then succeeds — a declined
  // charge keeps this so a retry reuses the already-saved card instead of
  // asking to re-enter it.
  const [justSavedPmId, setJustSavedPmId] = useState<string | null>(null);

  const { data: savedCards, isLoading: isLoadingCards, refetch: refetchSavedCards } = useGetSavedPaymentMethodsQuery(
    { customerId: customerId! },
    { skip: !customerId },
  );

  const hasSavedCards = (savedCards?.length ?? 0) > 0 || justSavedPmId !== null;
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  // Pre-select first saved card once loaded, or the card just saved above
  const firstCardId = savedCards?.[0]?.id ?? null;
  const effectiveSelected = selectedCardId ?? justSavedPmId ?? firstCardId;

  const showPicker = hasSavedCards && !useNewCard;

  const chargeWithPaymentMethod = async (pmId: string, wasJustSaved: boolean) => {
    const { error: stripeError, paymentIntent } = await stripe!.confirmCardPayment(
      paymentClientSecret,
      { payment_method: pmId },
    );
    if (stripeError) {
      // The card is already saved on the Customer (SetupIntent already
      // confirmed, or it was a pre-existing saved card) — only the charge
      // failed, so surface that distinction rather than a generic error.
      setError(
        wasJustSaved
          ? `${stripeError.message ?? 'Payment failed.'} Your card has been saved — select it below to try again.`
          : stripeError.message ?? 'Payment failed. Please try again.',
      );
      if (wasJustSaved) {
        setUseNewCard(false);
        setSelectedCardId(pmId);
        void refetchSavedCards();
      }
      return;
    }
    const finalPmId =
      typeof paymentIntent?.payment_method === 'string' ? paymentIntent.payment_method : pmId;
    await onSubmit({ method: 'card', paymentMethodId: finalPmId });
  };

  const handleSubmitSaved = async () => {
    if (!stripe || !effectiveSelected) return;
    setSubmitting(true);
    setError(null);
    try {
      await chargeWithPaymentMethod(effectiveSelected, effectiveSelected === justSavedPmId);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNew = async () => {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    try {
      // Step 1: save the card via a SetupIntent — this succeeds/attaches to
      // the Customer independent of whether the charge below succeeds, so a
      // declined payment never forces re-entering card details.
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
      setJustSavedPmId(pmId);
      // Step 2: charge the now-saved card.
      await chargeWithPaymentMethod(pmId, true);
    } finally {
      setSubmitting(false);
    }
  };

  // First card ever for this customer prompts a save confirmation before
  // charging; a customer that already has a saved card skips straight
  // through (they've already been asked once).
  const handleSubmitClick = () => {
    if (showPicker) {
      void handleSubmitSaved();
    } else if (!hasSavedCards) {
      setConfirmSaveOpen(true);
    } else {
      void handleSubmitNew();
    }
  };

  const handleConfirmSave = () => {
    setConfirmSaveOpen(false);
    void handleSubmitNew();
  };

  return (
    <div className="space-y-4">
      {isLoadingCards ? (
        <SavedCardSkeleton />
      ) : showPicker ? (
        <SavedCardPicker
          cards={savedCards!}
          selectedId={effectiveSelected}
          onSelect={setSelectedCardId}
          onUseNew={() => setUseNewCard(true)}
        />
      ) : (
        <PaymentElement
          options={{
            layout: 'tabs',
            wallets: { link: 'never', applePay: 'never', googlePay: 'never' },
          }}
        />
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="flex justify-between pt-1">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button
          type="button"
          onClick={handleSubmitClick}
          disabled={submitting || (!showPicker && (!stripe || !elements))}
        >
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Processing…
            </>
          ) : showPicker ? (
            'Pay with saved card'
          ) : (
            'Submit Payment'
          )}
        </Button>
      </div>

      <Dialog open={confirmSaveOpen} onOpenChange={setConfirmSaveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save card for future billing?</DialogTitle>
            <DialogDescription>
              This card will be saved on file for {clientName ? <strong>{clientName}</strong> : 'this customer'} and used
              to automatically charge future subscription renewals.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmSaveOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleConfirmSave}>
              Confirm &amp; Pay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── ACH / Bank Account form ────────────────────────────────────────────────────
function AchForm({
  onSubmit,
  onBack,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<AchFormInput>({
    resolver: zodResolver(achSchema),
    defaultValues: {
      accountHolderName: '',
      routingNumber: '',
      accountNumber: '',
      accountType: 'checking',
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

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4">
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

      <div className="flex justify-between pt-1">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button type="submit" disabled={submitting || !isFormValid}>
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
    </form>
  );
}

// ── Payment Link panel ─────────────────────────────────────────────────────────
function LinkPanel({
  onSubmit,
  onBack,
  customerId,
  clientEmail,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
  customerId: string;
  clientEmail?: string;
}) {
  const [sendLink, { isLoading }] = useSendPaymentLinkMutation();
  const [result, setResult] = useState<{ hostedInvoiceUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSend = async () => {
    setError(null);
    try {
      const res = await sendLink({ customerId }).unwrap();
      setResult(res);
      await onSubmit({ method: 'stripe_link' });
    } catch {
      setError('Failed to send payment link. Please try again.');
    }
  };

  return (
    <div className="space-y-4">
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
            <a
              href={result.hostedInvoiceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-medium underline"
            >
              View invoice <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
        {error && (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={isLoading}>
          Back
        </Button>
        <Button type="button" onClick={handleSend} disabled={isLoading || !!result}>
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

function InvoiceForm({
  onSubmit,
  onBack,
}: {
  onSubmit: (v: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
}) {
  const [terms, setTerms] = useState<string>('net_30');
  const [poNumber, setPoNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await onSubmit({ method: 'invoice', terms, poNumber: poNumber.trim() || undefined });
    } finally {
      setSubmitting(false);
    }
  };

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

      <div className="flex justify-between pt-1">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button type="button" onClick={handleSubmit} disabled={submitting}>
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
    </div>
  );
}

// ── PaymentStep (main export) ──────────────────────────────────────────────────
interface PaymentStepProps {
  initial?: PaymentSection;
  customerId?: string;
  clientEmail?: string;
  clientName?: string;
  onSubmit: (values: PaymentSubmitValues) => void | Promise<void>;
  onBack: () => void;
}

export function PaymentStep({
  customerId,
  clientEmail,
  clientName,
  onSubmit,
  onBack,
}: PaymentStepProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('card');
  const [createIntent, { isLoading: isCreatingIntent, error: intentError }] =
    useCreatePaymentIntentMutation();
  const [createSetupIntent, { isLoading: isCreatingSetupIntent, error: setupIntentError }] =
    useCreateSetupIntentMutation();
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null);
  // Elements is initialized with this (SetupIntent-mode) secret, not the
  // PaymentIntent's — a new card is saved via confirmSetup first, then
  // charged separately against paymentClientSecret via confirmCardPayment
  // (see CardForm), so a declined charge never loses the just-entered card.
  const [setupClientSecret, setSetupClientSecret] = useState<string | null>(null);

  useEffect(() => {
    if (!customerId) return;
    createIntent({ customerId })
      .unwrap()
      .then((res) => setPaymentClientSecret(res.clientSecret))
      .catch(() => {});
    createSetupIntent({ customerId })
      .unwrap()
      .then((res) => setSetupClientSecret(res.clientSecret))
      .catch(() => {});
  }, [customerId, createIntent, createSetupIntent]);

  const renderCardTab = () => {
    if (!customerId || isCreatingIntent || isCreatingSetupIntent || !paymentClientSecret || !setupClientSecret) {
      return (
        <div>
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
          <div className="flex justify-between">
            <Button type="button" variant="outline" onClick={onBack}>
              Back
            </Button>
          </div>
        </div>
      );
    }
    return (
      <Elements
        stripe={stripePromise}
        options={{ clientSecret: setupClientSecret, appearance: { theme: 'stripe' } }}
      >
        <CardForm
          onSubmit={onSubmit}
          onBack={onBack}
          customerId={customerId}
          paymentClientSecret={paymentClientSecret}
          clientName={clientName}
        />
      </Elements>
    );
  };

  return (
    <div className="space-y-4">
      <TabSelector active={activeTab} onSelect={setActiveTab} />

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <CardHeader />
        <div className="px-5 py-5">
          {activeTab === 'card'    && renderCardTab()}
          {activeTab === 'ach'     && <AchForm onSubmit={onSubmit} onBack={onBack} />}
          {activeTab === 'link'    && customerId && (
            <LinkPanel
              onSubmit={onSubmit}
              onBack={onBack}
              customerId={customerId}
              clientEmail={clientEmail}
            />
          )}
          {activeTab === 'invoice' && <InvoiceForm onSubmit={onSubmit} onBack={onBack} />}
        </div>
      </div>
    </div>
  );
}
