import { describe, expect, it } from 'vitest';

import { changeNextBillingDateSchema, pauseSubscriptionSchema } from './schemas';

describe('pauseSubscriptionSchema', () => {
  it('accepts a valid reason', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'Client requested a break' });
    expect(result.success).toBe(true);
  });

  // 2026-10-27, explicit user decision — reason became optional (dropped
  // the mandatory-reason banner + min(6) requirement), mirroring
  // CancelSubscriptionDto's own reason field going optional on 2026-09-29.
  // See schemas.ts's own doc comment.
  it('accepts a short reason — no minimum length anymore', () => {
    const result = pauseSubscriptionSchema.safeParse({ reason: 'no' });
    expect(result.success).toBe(true);
  });

  it('accepts a missing reason — optional field', () => {
    const result = pauseSubscriptionSchema.safeParse({});
    expect(result.success).toBe(true);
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
