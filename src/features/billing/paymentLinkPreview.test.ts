import { describe, expect, it } from 'vitest';

import type { Coupon } from './paymentLinkApi';
import { buildPaymentLinkPreview, describeCoupon, formatMoney } from './paymentLinkPreview';

// 2026-12-21: Create Payment Link's invoice preview.

const coupon = (over: Partial<Coupon>): Coupon => ({
  id: 'C',
  name: 'Promo',
  percentOff: null,
  amountOffCents: null,
  currency: null,
  duration: 'once',
  durationInMonths: null,
  ...over,
});

const MONTHLY = { description: 'P&D Basic · Monthly', quantity: 1, unitCents: 119900, recurring: true };
const SETUP_FEE = { description: 'Setup fee', quantity: 1, unitCents: 25000, recurring: false };

describe('payment link invoice preview', () => {
  it('a one-time payment: line amounts, subtotal and total, no renewal', () => {
    const preview = buildPaymentLinkPreview({
      lines: [
        { description: 'Onboarding fee', quantity: 1, unitCents: 50000, recurring: false },
        { description: 'Background checks', quantity: 4, unitCents: 2500, recurring: false },
      ],
      coupon: null,
      currency: 'usd',
      interval: null,
    });
    expect(preview.lines.map((l) => l.amountCents)).toEqual([50000, 10000]);
    expect(preview.subtotalCents).toBe(60000);
    expect(preview.discountCents).toBe(0);
    expect(preview.totalCents).toBe(60000);
    expect(preview.renewal).toBeNull();
  });

  it('a percentage coupon comes off the whole first invoice, setup fee included', () => {
    const preview = buildPaymentLinkPreview({
      lines: [MONTHLY, SETUP_FEE],
      coupon: coupon({ percentOff: 25 }),
      currency: 'usd',
      interval: 'month',
    });
    expect(preview.subtotalCents).toBe(144900);
    expect(preview.discountCents).toBe(36225);
    expect(preview.totalCents).toBe(108675);
    // `once`: the renewal is the full recurring price, no setup fee.
    expect(preview.renewal).toEqual({
      interval: 'month',
      fullCents: 119900,
      discountedCents: null,
      discountMonths: null,
    });
  });

  it('a repeating amount-off coupon keeps the renewal discounted for its months', () => {
    const preview = buildPaymentLinkPreview({
      lines: [MONTHLY],
      coupon: coupon({ amountOffCents: 10000, currency: 'usd', duration: 'repeating', durationInMonths: 3 }),
      currency: 'usd',
      interval: 'month',
    });
    expect(preview.totalCents).toBe(109900);
    expect(preview.renewal).toMatchObject({ discountedCents: 109900, discountMonths: 3 });
  });

  it('an amount off never takes the total below zero', () => {
    const preview = buildPaymentLinkPreview({
      lines: [{ description: 'Fee', quantity: 1, unitCents: 3000, recurring: false }],
      coupon: coupon({ amountOffCents: 5000, currency: 'usd' }),
      currency: 'usd',
      interval: null,
    });
    expect(preview.discountCents).toBe(3000);
    expect(preview.totalCents).toBe(0);
  });

  it("an amount off in another currency doesn't apply", () => {
    const preview = buildPaymentLinkPreview({
      lines: [{ description: 'Fee', quantity: 1, unitCents: 3000, recurring: false }],
      coupon: coupon({ amountOffCents: 500, currency: 'usd' }),
      currency: 'eur',
      interval: null,
    });
    expect(preview.couponNotApplicable).toBe(true);
    expect(preview.totalCents).toBe(3000);
  });

  it('describes coupons and formats money to the cent', () => {
    expect(describeCoupon(coupon({ percentOff: 25 }))).toBe('25% off · one payment');
    expect(
      describeCoupon(coupon({ amountOffCents: 5000, currency: 'usd', duration: 'repeating', durationInMonths: 1 })),
    ).toBe('$50.00 off · 1 month');
    expect(describeCoupon(coupon({ percentOff: 10, duration: 'forever' }))).toBe('10% off · every payment');
    expect(formatMoney(174997, 'usd')).toBe('$1,749.97');
    expect(formatMoney(2000, 'eur')).toBe('€20.00');
  });
});
