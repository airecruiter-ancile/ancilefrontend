import type { Coupon, RecurringInterval } from '@/features/billing/paymentLinkApi';

/** One invoice line — `recurring: false` lines (a setup fee) bill on the first invoice only. */
export interface PreviewLine {
  description: string;
  quantity: number;
  unitCents: number;
  recurring: boolean;
}

export interface PaymentLinkPreview {
  lines: (PreviewLine & { amountCents: number })[];
  subtotalCents: number;
  discountCents: number;
  /** What the client pays on the link — the first invoice. */
  totalCents: number;
  /** The coupon can't apply (an amount off in another currency). */
  couponNotApplicable: boolean;
  /** Each later invoice, for a recurring link; null for a one-time payment. */
  renewal: {
    interval: RecurringInterval;
    fullCents: number;
    /** Renewal with the coupon still applied — null when it no longer applies after the first. */
    discountedCents: number | null;
    /** For a `repeating` coupon: how many months the discount lasts. */
    discountMonths: number | null;
  } | null;
}

/** Whether a coupon can be applied to an amount in `currency` (percentages always can). */
export function couponAppliesTo(coupon: Coupon, currency: string): boolean {
  return coupon.percentOff !== null || coupon.currency?.toLowerCase() === currency.toLowerCase();
}

function discountOf(subtotalCents: number, coupon: Coupon | null): number {
  if (coupon === null || subtotalCents <= 0) return 0;
  if (coupon.percentOff !== null) return Math.round((subtotalCents * coupon.percentOff) / 100);
  return Math.min(coupon.amountOffCents ?? 0, subtotalCents);
}

/**
 * The invoice the client gets once they pay — the same arithmetic Stripe
 * applies to a checkout: the coupon comes off the whole first invoice
 * (setup fee included); a `once` coupon is gone by the renewal, `forever`
 * stays, `repeating` stays for its months.
 */
export function buildPaymentLinkPreview(input: {
  lines: PreviewLine[];
  coupon: Coupon | null;
  currency: string;
  interval: RecurringInterval | null;
}): PaymentLinkPreview {
  const lines = input.lines.map((line) => ({
    ...line,
    amountCents: line.unitCents * line.quantity,
  }));
  const subtotalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
  const couponNotApplicable =
    input.coupon !== null && !couponAppliesTo(input.coupon, input.currency);
  const coupon = couponNotApplicable ? null : input.coupon;
  const discountCents = discountOf(subtotalCents, coupon);

  let renewal: PaymentLinkPreview['renewal'] = null;
  if (input.interval !== null) {
    const fullCents = lines
      .filter((line) => line.recurring)
      .reduce((sum, line) => sum + line.amountCents, 0);
    const keepsDiscount = coupon !== null && coupon.duration !== 'once';
    renewal = {
      interval: input.interval,
      fullCents,
      discountedCents: keepsDiscount ? fullCents - discountOf(fullCents, coupon) : null,
      discountMonths: keepsDiscount && coupon.duration === 'repeating' ? coupon.durationInMonths : null,
    };
  }

  return {
    lines,
    subtotalCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
    couponNotApplicable,
    renewal,
  };
}

/** "25% off" / "$50.00 off" — plus how long, for a recurring payment. */
export function describeCoupon(coupon: Coupon): string {
  const off =
    coupon.percentOff !== null
      ? `${coupon.percentOff}% off`
      : `${formatMoney(coupon.amountOffCents ?? 0, coupon.currency ?? 'usd')} off`;
  const howLong =
    coupon.duration === 'once'
      ? 'one payment'
      : coupon.duration === 'forever'
        ? 'every payment'
        : `${coupon.durationInMonths ?? 0} month${coupon.durationInMonths === 1 ? '' : 's'}`;
  return `${off} · ${howLong}`;
}

/** Cents in any ISO currency, to the cent ($1,749.97, €20.00). */
export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

export const INTERVAL_LABEL: Record<RecurringInterval, string> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};
