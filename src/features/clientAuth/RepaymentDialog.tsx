import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { AlertCircle, CheckCircle2, CreditCard, ExternalLink, Loader2, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  payPastDueInvoice,
  startRepaymentCardSetup,
  type ClientCardAccount,
  type ClientPastDueInvoice,
  type RepaymentOutcome,
} from '@/features/clientAuth/api';
import { cardBrandName, cardExpiry, formatMoney } from '@/features/clientAuth/paymentMethodDisplay';
import { getStripePromise } from '@/lib/stripe';
import { cn } from '@/lib/utils';

/** What the client can do about a decline, by Stripe's decline code. */
const DECLINE_HINTS: Record<string, string> = {
  insufficient_funds: 'Make sure funds are available, or use a different card.',
  expired_card: 'This card has expired — add a new card.',
  lost_card: 'This card can no longer be used — add a new card.',
  stolen_card: 'This card can no longer be used — add a new card.',
  incorrect_cvc: 'Check the security code, or add the card again.',
  card_velocity_exceeded: 'The card has reached its limit — try again later or use a different card.',
  do_not_honor: 'Your bank declined the payment — contact your bank or use a different card.',
  generic_decline: 'Your bank declined the payment — contact your bank or use a different card.',
};

type Mode = 'existing' | 'new';
type Failure = { message: string; hint: string | null };

interface RepaymentDialogProps {
  accessToken: string;
  account: ClientCardAccount;
  invoice: ClientPastDueInvoice | null;
  onOpenChange: (open: boolean) => void;
  /** After a successful payment (reload the account). */
  onPaid: () => void;
}

/**
 * "Update Payment Method & Pay Now" for a failed card renewal: retry the
 * card on file, or add a new card (Stripe Elements — the card is saved to
 * the client's Stripe customer and also pays future renewals). The result
 * shows straight away: paid (account active again, confirmation emailed) or
 * the bank's decline reason. A card asking for 3-D Secure is authenticated
 * in the browser, then confirmed with the server. Stripe's own hosted
 * invoice page is offered as an alternative way to pay.
 */
export function RepaymentDialog({ accessToken, account, invoice, onOpenChange, onPaid }: RepaymentDialogProps) {
  const hasCard = account.paymentMethod.type === 'card' && account.paymentMethod.last4 !== null;
  const [mode, setMode] = useState<Mode>(hasCard ? 'existing' : 'new');
  const [paying, setPaying] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [paid, setPaid] = useState<{ amountCents: number; currency: string } | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);

  const open = invoice !== null;
  useEffect(() => {
    if (!open) return;
    setMode(hasCard ? 'existing' : 'new');
    setPaying(false);
    setFailure(null);
    setPaid(null);
    setSetupSecret(null);
    setSetupError(null);
  }, [open, hasCard]);

  // The new-card form needs a SetupIntent; created the first time it's shown.
  useEffect(() => {
    if (!open || mode !== 'new' || setupSecret) return;
    let cancelled = false;
    startRepaymentCardSetup(accessToken, account.clientId)
      .then((secret) => {
        if (!cancelled) setSetupSecret(secret);
      })
      .catch((err: unknown) => {
        if (!cancelled) setSetupError(err instanceof Error ? err.message : 'Could not load the card form.');
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, setupSecret, accessToken, account.clientId]);

  if (!invoice) {
    return null;
  }

  /** Charges the invoice; completes 3-D Secure in the browser when asked. */
  const pay = async (paymentMethodId?: string) => {
    setPaying(true);
    setFailure(null);
    try {
      let outcome: RepaymentOutcome = await payPastDueInvoice(accessToken, {
        clientId: account.clientId,
        invoiceId: invoice.invoiceId,
        ...(paymentMethodId && { paymentMethodId }),
      });
      if (outcome.status === 'requires_action') {
        const stripe = await getStripePromise();
        const result = stripe ? await stripe.handleNextAction({ clientSecret: outcome.clientSecret }) : null;
        if (!result || result.error) {
          setFailure({
            message: result?.error?.message ?? 'Your bank could not confirm the payment.',
            hint: 'Try again, or use a different card.',
          });
          return;
        }
        outcome = await payPastDueInvoice(accessToken, {
          clientId: account.clientId,
          invoiceId: invoice.invoiceId,
        });
      }
      if (outcome.status === 'succeeded') {
        setPaid({ amountCents: outcome.amountCents, currency: outcome.currency });
        onPaid();
      } else if (outcome.status === 'failed') {
        setFailure({
          message: outcome.message,
          hint: DECLINE_HINTS[outcome.declineCode ?? outcome.code ?? ''] ?? null,
        });
      } else {
        setFailure({ message: 'Your bank still needs to confirm this payment.', hint: 'Please try again.' });
      }
    } catch (err) {
      setFailure({
        message: err instanceof Error ? err.message : 'Could not take the payment.',
        hint: null,
      });
    } finally {
      setPaying(false);
    }
  };

  const amount = formatMoney(invoice.amountCents, invoice.currency);
  const pm = account.paymentMethod;
  const expiry = cardExpiry(pm);

  return (
    <Dialog open={open} onOpenChange={(next) => !paying && onOpenChange(next)}>
      <DialogContent className="max-w-lg">
        {paid ? (
          <div className="flex flex-col items-center py-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <DialogTitle className="mt-5 text-lg">Payment successful</DialogTitle>
            <DialogDescription className="mt-2 max-w-sm">
              {formatMoney(paid.amountCents, paid.currency)} paid for {invoice.planName}. Your account is
              active again — we&apos;ve emailed you a confirmation with the invoice.
            </DialogDescription>
            <Button className="mt-6 w-full" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Update payment method &amp; pay now</DialogTitle>
              <DialogDescription>
                Your payment for {invoice.planName} didn&apos;t go through. Pay it now to keep your account
                active.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-slate-600">Amount due</span>
                <span className="text-lg font-semibold text-slate-900">{amount}</span>
              </div>
              {invoice.failureMessage ? (
                <p className="mt-1 text-xs text-slate-500">Last attempt: {invoice.failureMessage}</p>
              ) : null}
            </div>

            <div className="grid gap-2" role="radiogroup" aria-label="How to pay">
              {hasCard ? (
                <ModeOption
                  selected={mode === 'existing'}
                  onSelect={() => setMode('existing')}
                  icon={<RotateCcw className="h-4 w-4" />}
                  title={`Retry ${cardBrandName(pm)} ending ${pm.last4 ?? ''}`}
                  subtitle={expiry ? `Expires ${expiry}` : 'The card on file'}
                />
              ) : null}
              <ModeOption
                selected={mode === 'new'}
                onSelect={() => setMode('new')}
                icon={<Plus className="h-4 w-4" />}
                title="Use a new card"
                subtitle="It will also be used for future renewals"
              />
            </div>

            {mode === 'new' ? (
              setupError ? (
                <p className="text-sm text-red-600">{setupError}</p>
              ) : setupSecret ? (
                <Elements
                  stripe={getStripePromise()}
                  options={{ clientSecret: setupSecret, appearance: { theme: 'stripe' } }}
                >
                  <NewCardForm paying={paying} amount={amount} onCardSaved={pay} onError={setFailure} />
                </Elements>
              ) : (
                <div className="flex h-24 items-center justify-center text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )
            ) : null}

            {failure ? (
              <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-medium">{failure.message}</p>
                  {failure.hint ? <p className="mt-0.5 text-red-600/90">{failure.hint}</p> : null}
                </div>
              </div>
            ) : null}

            {mode === 'existing' ? (
              <Button className="w-full" disabled={paying} onClick={() => void pay()}>
                {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                Retry payment · {amount}
              </Button>
            ) : null}

            {invoice.hostedInvoiceUrl ? (
              <a
                href={invoice.hostedInvoiceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                Or pay on Stripe&apos;s secure invoice page
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ModeOption({
  selected,
  onSelect,
  icon,
  title,
  subtitle,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
        selected ? 'border-blue-500 bg-blue-50/60 ring-1 ring-blue-500' : 'border-slate-200 hover:border-slate-300',
      )}
    >
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
          selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{subtitle}</span>
      </span>
    </button>
  );
}

/** The new card, saved to the client's Stripe customer before paying with it. */
function NewCardForm({
  paying,
  amount,
  onCardSaved,
  onError,
}: {
  paying: boolean;
  amount: string;
  onCardSaved: (paymentMethodId: string) => Promise<void>;
  onError: (failure: Failure | null) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [saving, setSaving] = useState(false);
  // A SetupIntent confirms once: after a decline the saved card is reused.
  const [savedPmId, setSavedPmId] = useState<string | null>(null);

  const submit = async () => {
    if (savedPmId) {
      await onCardSaved(savedPmId);
      return;
    }
    if (!stripe || !elements) return;
    setSaving(true);
    onError(null);
    try {
      const { error, setupIntent } = await stripe.confirmSetup({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: 'if_required',
      });
      const pmId = typeof setupIntent?.payment_method === 'string' ? setupIntent.payment_method : null;
      if (error || !pmId) {
        onError({ message: error?.message ?? 'Could not save the card.', hint: null });
        return;
      }
      setSavedPmId(pmId);
      await onCardSaved(pmId);
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || paying;
  return (
    <div className="space-y-3">
      <PaymentElement
        options={{ layout: 'tabs', wallets: { link: 'never', applePay: 'never', googlePay: 'never' } }}
        onChange={() => onError(null)}
      />
      <Button className="w-full" disabled={busy || !stripe} onClick={() => void submit()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
        {savedPmId ? 'Retry payment' : 'Save card & pay'} · {amount}
      </Button>
    </div>
  );
}
