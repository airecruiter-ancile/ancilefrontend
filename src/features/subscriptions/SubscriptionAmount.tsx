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
 * on hover: package price, card fee, recurring total, and — when the
 * package has one — the one-time setup fee and the first payment it made.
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
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help underline decoration-dotted underline-offset-4">
          {formatCurrencyExact(b.recurringTotal)}
        </span>
      </TooltipTrigger>
      <TooltipContent side="left" className="w-64 space-y-1 text-xs">
        <p className="mb-1 font-semibold">Billed every {unit}</p>
        {row('Package price', formatCurrencyExact(b.packagePrice))}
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
            <div className="border-t pt-1">{row('First payment total', formatCurrencyExact(b.firstPaymentTotal), true)}</div>
          </>
        ) : null}
        {b.cardFeePercent === null ? (
          <p className="mt-1 text-muted-foreground">Not card-billed — no card processing fee.</p>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}
