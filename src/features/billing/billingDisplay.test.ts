import { describe, expect, it } from 'vitest';

import {
  firstAttemptSummary,
  formatPeriod,
  humanizeWebhookType,
  shortDay,
  shortInvoiceNumber,
} from './billingDisplay';

// 2026-12-18: the Billing page's Invoice history and Stripe webhooks redesign.

describe('billing display helpers', () => {
  it('the invoice number without the ANCILE- prefix', () => {
    expect(shortInvoiceNumber('ANCILE-INV-000412')).toBe('INV-000412');
    expect(shortInvoiceNumber(undefined)).toBeNull();
  });

  it('days as "Dec 18" this year, with the year otherwise', () => {
    const thisYear = new Date().getFullYear();
    expect(shortDay(`${thisYear}-12-18T10:00:00`)).toBe('Dec 18');
    expect(shortDay('2019-03-05T10:00:00')).toBe('Mar 5, 2019');
  });

  it('a billing period on one line', () => {
    const y = new Date().getFullYear();
    expect(formatPeriod(`${y}-11-18T00:00:00`, `${y}-12-18T00:00:00`)).toBe('Nov 18 – Dec 18');
  });

  it.each([
    ['invoice.payment_failed', 'Invoice payment failed'],
    ['invoice_payment.paid', 'Invoice payment paid'],
    ['customer.subscription.updated', 'Subscription updated'],
    ['payment_intent.succeeded', 'Payment intent succeeded'],
  ])('webhook %s reads "%s"', (type, label) => {
    expect(humanizeWebhookType(type)).toBe(label);
  });

  it('first-attempt deliveries out of the recent ones', () => {
    expect(
      firstAttemptSummary([
        { status: 'delivered', attemptCount: 1 },
        { status: 'delivered', attemptCount: 2 },
        { status: 'failed', attemptCount: 3 },
      ]),
    ).toEqual({ firstAttempt: 1, total: 3 });
  });
});
