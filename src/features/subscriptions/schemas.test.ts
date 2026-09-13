import { describe, expect, it } from 'vitest';

import { changeNextBillingDateSchema, pauseSubscriptionSchema } from './schemas';

describe('pauseSubscriptionSchema', () => {
  it('accepts a valid reason with no refund amount given (defaults to undefined, not required)', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'Client requested a break' });
    expect(result.success).toBe(true);
  });

  it('accepts a valid reason with a positive refund amount', () => {
    const result = pauseSubscriptionSchema.safeParse({
      reason: 'Client requested a break',
      refundAmount: 25.5,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a refund amount of exactly 0 (pause with no credit)', () => {
    const result = pauseSubscriptionSchema.safeParse({
      reason: 'Client requested a break',
      refundAmount: 0,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a negative refund amount', () => {
    const result = pauseSubscriptionSchema.safeParse({
      reason: 'Client requested a break',
      refundAmount: -5,
    });
    expect(result.success).toBe(false);
  });

  it('still rejects a too-short reason regardless of the refund amount', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'no', refundAmount: 10 });
    expect(result.success).toBe(false);
  });
});

describe('changeNextBillingDateSchema', () => {
  it('accepts a future date', () => {
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    expect(changeNextBillingDateSchema.safeParse({ nextBillingDate: future }).success).toBe(true);
  });

  it('rejects a past date', () => {
    const result = changeNextBillingDateSchema.safeParse({ nextBillingDate: '2020-01-01' });
    expect(result.success).toBe(false);
  });

  it('rejects an empty value', () => {
    expect(changeNextBillingDateSchema.safeParse({ nextBillingDate: '' }).success).toBe(false);
  });
});
