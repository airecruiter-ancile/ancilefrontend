import { describe, expect, it } from 'vitest';

import { changeNextBillingDateSchema } from './schemas';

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
