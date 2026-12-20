import { CreditCard, Loader2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrencyExact } from '@/lib/format';
import { cn } from '@/lib/utils';

import {
  useChargeFacilityPaymentMutation,
  useGetFacilityPaymentMethodsQuery,
  usePreviewFacilityPaymentMutation,
  type FacilityPaymentQuote,
} from '../api';

interface FacilityPaymentStepProps {
  /** The link's signed token — every call is gated by it. */
  token: string;
  /** Paid (or covered by credit): the forms come next. */
  onPaid: () => void;
  /** Shown instead when the company has no saved card to use. */
  fallback: React.ReactNode;
}

const money = (cents: number) => formatCurrencyExact(cents / 100);

function Breakdown({ quote }: { quote: FacilityPaymentQuote }) {
  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-card px-4 py-3 text-sm">
      <div className="flex justify-between text-muted-foreground">
        <span>Package subtotal</span>
        <span className="tabular-nums">{money(quote.packageSubtotalCents)}</span>
      </div>
      {quote.setupFeeCents > 0 ? (
        <div className="flex justify-between text-muted-foreground">
          <span>Setup fee</span>
          <span className="tabular-nums">{money(quote.setupFeeCents)}</span>
        </div>
      ) : null}
      {quote.cardFeeCents > 0 ? (
        <div className="flex justify-between text-muted-foreground">
          <span>Card processing fee (3%)</span>
          <span className="tabular-nums">{money(quote.cardFeeCents)}</span>
        </div>
      ) : null}
      {quote.creditAppliedCents > 0 ? (
        <div className="flex justify-between font-medium text-emerald-700 dark:text-emerald-400">
          <span>Account credit</span>
          <span className="tabular-nums">−{money(quote.creditAppliedCents)}</span>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-foreground">
        <span>Due now</span>
        <span className="tabular-nums">{money(quote.totalDueCents)}</span>
      </div>
    </div>
  );
}

/**
 * ATS Funnl "Add a facility" link's payment: a card the company already has
 * on Stripe — pick one, see the first payment (card fee, any account credit
 * taken off), pay. The forms come next. No saved card: `fallback` (the usual
 * new-card form).
 */
export function FacilityPaymentStep({ token, onPaid, fallback }: FacilityPaymentStepProps) {
  const { data: cards = [], isLoading } = useGetFacilityPaymentMethodsQuery(token);
  const [previewPayment] = usePreviewFacilityPaymentMutation();
  const [chargePayment] = useChargeFacilityPaymentMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quote, setQuote] = useState<FacilityPaymentQuote | null>(null);
  const [busy, setBusy] = useState<'quote' | 'pay' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your saved cards…
      </div>
    );
  }
  if (cards.length === 0) {
    return <>{fallback}</>;
  }

  const choose = async (paymentMethodId: string) => {
    setSelectedId(paymentMethodId);
    setQuote(null);
    setError(null);
    setBusy('quote');
    try {
      setQuote(await previewPayment({ token, paymentMethodId }).unwrap());
    } catch (err) {
      setError(parseApiError(err, 'Could not work out the payment. Please try again.').message);
    } finally {
      setBusy(null);
    }
  };

  const pay = async () => {
    if (!selectedId) return;
    setError(null);
    setBusy('pay');
    try {
      await chargePayment({ token, paymentMethodId: selectedId }).unwrap();
      onPaid();
    } catch (err) {
      setError(parseApiError(err, 'The payment did not go through. Please try again.').message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Pay with a card your company already has on file. It&apos;s also used for this facility&apos;s renewals.
      </p>
      <div role="radiogroup" aria-label="Saved cards" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-1 py-1">
        {cards.map((card) => {
          const selected = card.id === selectedId;
          const label = `${card.brand} •••• ${card.last4}`;
          return (
            <button
              key={card.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={label}
              disabled={busy !== null}
              onClick={() => void choose(card.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition',
                selected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/40',
              )}
            >
              <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex-1">
                <span className="block text-sm font-semibold capitalize">{label}</span>
                <span className="block text-xs text-muted-foreground">
                  Expires {String(card.expMonth).padStart(2, '0')}/{card.expYear}
                </span>
              </span>
              {selected && busy === 'quote' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            </button>
          );
        })}
      </div>

      {quote ? <Breakdown quote={quote} /> : null}
      {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

      <Button type="button" className="w-full" disabled={!quote || busy !== null} onClick={() => void pay()}>
        {busy === 'pay' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {!quote
          ? 'Choose a card'
          : quote.totalDueCents === 0
            ? 'Continue — covered by credit'
            : `Pay ${money(quote.totalDueCents)} & continue`}
      </Button>
    </div>
  );
}
