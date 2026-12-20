import { ArrowLeft, CreditCard, Loader2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrencyExact } from '@/lib/format';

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
  /** Back to the (view-only) Billing step. */
  onBack?: () => void;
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
          <span>Applied account credit</span>
          <span className="tabular-nums">−{money(quote.creditAppliedCents)}</span>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-foreground">
        <span>Total amount due now</span>
        <span className="tabular-nums">{money(quote.totalDueCents)}</span>
      </div>
    </div>
  );
}

/** "No payment method on file" / "Couldn't load…" — the step's centred notice. */
function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
      <CreditCard className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <div className="max-w-sm text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

/**
 * ATS Funnl "Add a facility" link's payment — only ever a card the company
 * already has on Stripe (never a new-card form): every saved card, each with
 * "Use this card"; that shows the first payment (card fee, any account
 * credit taken off) under it, and "Pay … & continue" takes it. No saved
 * card: "No payment method on file". The forms come next.
 */
export function FacilityPaymentStep({ token, onPaid, onBack }: FacilityPaymentStepProps) {
  const { data: cards = [], isLoading, isError, refetch } = useGetFacilityPaymentMethodsQuery(token);
  const [previewPayment] = usePreviewFacilityPaymentMutation();
  const [chargePayment] = useChargeFacilityPaymentMutation();
  const [quoted, setQuoted] = useState<{ id: string; quote: FacilityPaymentQuote } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chooseCard = async (paymentMethodId: string) => {
    setError(null);
    setBusyId(paymentMethodId);
    try {
      if (quoted?.id !== paymentMethodId) {
        // First click: what will be charged, with credit taken off.
        setQuoted({ id: paymentMethodId, quote: await previewPayment({ token, paymentMethodId }).unwrap() });
        return;
      }
      await chargePayment({ token, paymentMethodId }).unwrap();
      onPaid();
    } catch (err) {
      setError(parseApiError(err, 'The payment did not go through. Please try again.').message);
    } finally {
      setBusyId(null);
    }
  };

  let content: React.ReactNode;
  if (isLoading) {
    content = (
      <div className="flex flex-1 items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your saved cards…
      </div>
    );
  } else if (isError) {
    content = (
      <Notice title="Couldn't load your saved cards">
        <p>Please try again in a moment.</p>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
          Retry
        </Button>
      </Notice>
    );
  } else if (cards.length === 0) {
    content = (
      <Notice title="No payment method on file">
        Stripe has no saved card for your company yet. Please contact Ancile to add one, then open this link
        again.
      </Notice>
    );
  } else {
    content = (
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-1">
        <p className="text-sm text-muted-foreground">
          Your company already has a payment method on file with Stripe. The first payment is taken from the one
          you choose, with any account credit taken off first — it&apos;s also used for renewals.
        </p>
        {cards.map((card) => {
          const isQuoted = quoted?.id === card.id;
          return (
            <div key={card.id} className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold capitalize text-foreground">
                      {card.brand} •••• {card.last4}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Expires {String(card.expMonth).padStart(2, '0')}/{card.expYear}
                    </p>
                  </div>
                </div>
                {isQuoted ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId !== null}
                    onClick={() => setQuoted(null)}
                  >
                    Cancel
                  </Button>
                ) : (
                  <Button type="button" size="sm" disabled={busyId !== null} onClick={() => void chooseCard(card.id)}>
                    {busyId === card.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Use this card
                  </Button>
                )}
              </div>
              {isQuoted ? (
                <div className="space-y-3">
                  <Breakdown quote={quoted.quote} />
                  <Button
                    type="button"
                    className="w-full"
                    disabled={busyId !== null}
                    onClick={() => void chooseCard(card.id)}
                  >
                    {busyId === card.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {quoted.quote.totalDueCents === 0
                      ? 'Continue — covered by credit'
                      : `Pay ${money(quoted.quote.totalDueCents)} & continue`}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
        {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {content}
      {onBack ? (
        <div className="flex shrink-0 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onBack} disabled={busyId !== null}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
        </div>
      ) : null}
    </div>
  );
}
