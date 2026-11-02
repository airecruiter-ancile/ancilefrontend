import { describe, expect, it } from 'vitest';

import { changeNextBillingDateSchema, pauseSubscriptionSchema } from './schemas';

describe('pauseSubscriptionSchema', () => {
  it('accepts a valid reason', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'Client requested a break' });
    expect(result.success).toBe(true);
  });

  it('accepts a short reason — no minimum length beyond non-empty', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'no' });
    expect(result.success).toBe(true);
  });

  // 2026-11-02, explicit user decision — the reason is required again.
  it.each([{}, { reason: '' }, { reason: '   ' }])('rejects a missing or blank reason (%j)', (input) => {
    expect(pauseSubscriptionSchema.safeParse(input).success).toBe(false);
  });

  it('rejects a reason over 500 characters', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'a'.repeat(501) });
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
