import { Info } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatCurrencyExact } from '@/lib/format';
import type { Subscription } from '@/types/domain';

const CYCLE_UNIT: Record<Subscription['billingCycle'], string> = {
  weekly: 'week',
  monthly: 'month',
  annual: 'year',
};

/**
 * The Subscriptions list's Amount cell — what the client is actually billed
 * each cycle, matching Stripe's own figure (package price + 3% card
 * processing fee for a card-billed subscription), with the full breakdown
 * on hovering (or focusing) the ⓘ icon next to it: package price, card
 * fee, recurring total, and — when the package has one — the one-time
 * setup fee and the first payment it made.
 */
export function SubscriptionAmount({ subscription }: { subscription: Subscription }) {
  const b = subscription.amountBreakdown;
  if (!b) {
    return <>{formatCurrencyExact(subscription.amount)}</>;
  }
  const unit = CYCLE_UNIT[subscription.billingCycle];
  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-6 ${strong ? 'font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );

  return (
    <span className="inline-flex items-center justify-end gap-1">
      {formatCurrencyExact(b.recurringTotal)}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Show price breakdown"
            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:text-foreground"
          >
            <Info className="h-3.5 w-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" className="w-64 space-y-1 text-left text-xs">
          <p className="mb-1 font-semibold">Billed every {unit}</p>
          {b.stripePrice ? (
            <p className="mb-1 text-muted-foreground">
              Billed in Stripe at this client's own price, not the package price.
            </p>
          ) : null}
          {row(b.stripePrice ? 'Stripe price' : 'Package price', formatCurrencyExact(b.packagePrice))}
          {b.cardFeePercent !== null
            ? row(`Card processing fee (${b.cardFeePercent}%)`, formatCurrencyExact(b.cardFee))
            : null}
          <div className="border-t pt-1">
            {row(`Total / ${unit}`, formatCurrencyExact(b.recurringTotal), true)}
          </div>
          {b.setupFee > 0 ? (
            <>
              <p className="mb-1 mt-2 font-semibold">First payment</p>
              {row('Package price', formatCurrencyExact(b.packagePrice))}
              {row('One-time setup fee', formatCurrencyExact(b.setupFee))}
              {b.cardFeePercent !== null
                ? row(
                    `Card processing fee (${b.cardFeePercent}%)`,
                    formatCurrencyExact(b.firstPaymentTotal - b.packagePrice - b.setupFee),
                  )
                : null}
              <div className="border-t pt-1">
                {row('First payment total', formatCurrencyExact(b.firstPaymentTotal), true)}
              </div>
            </>
          ) : null}
          {b.cardFeePercent === null && !b.stripePrice ? (
            <p className="mt-1 text-muted-foreground">Not card-billed — no card processing fee.</p>
          ) : null}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

/**
 * The Amount cell with how the client pays under it (Card, the bank, …) —
 * the Subscriptions list and the client page's Subscriptions tab, so both
 * show the same billed figure.
 */
export function SubscriptionPrice({ subscription }: { subscription: Subscription }) {
  const method = subscription.paymentMethod;
  return (
    <>
      <SubscriptionAmount subscription={subscription} />
      {subscription.paymentMethodMissing ? (
        <div
          className="text-[10px] font-medium text-amber-700 dark:text-amber-400"
          title="Stripe has no record of the saved payment method in the connected account — collect it again."
        >
          Payment method missing
        </div>
      ) : method && (method.type !== 'other' || method.label) ? (
        <div className="text-[10px] text-muted-foreground">
          {method.type === 'card'
            ? 'Card'
            : method.type === 'ach'
              ? (method.label?.split(' — ')[0] ?? 'ACH')
              : method.label}
        </div>
      ) : null}
    </>
  );
}
