import { describe, expect, it } from 'vitest';

import { wasUpdated } from './auditStamp';

describe('wasUpdated', () => {
  const created = '2026-12-21T19:01:00.000Z';

  it('a row stamped at its creation was not updated', () => {
    expect(wasUpdated(created, created)).toBe(false);
  });

  it('writes within a minute of creation are still the creation', () => {
    expect(wasUpdated(created, '2026-12-21T19:01:00.640Z')).toBe(false);
    expect(wasUpdated(created, '2026-12-21T19:01:59.999Z')).toBe(false);
  });

  it('a change a minute or more later is an update', () => {
    expect(wasUpdated(created, '2026-12-21T19:02:00.000Z')).toBe(true);
    expect(wasUpdated(created, '2026-12-22T08:00:00.000Z')).toBe(true);
  });

  it('no updatedAt — nothing to show; no createdAt — show what there is', () => {
    expect(wasUpdated(created, undefined)).toBe(false);
    expect(wasUpdated(undefined, created)).toBe(true);
  });
});
