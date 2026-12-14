import { describe, expect, it } from 'vitest';

import { maskStoredPhone } from './phoneMask';

describe('maskStoredPhone', () => {
  it.each([
    ['+1 (555) 123-4567', '+1 (555) 123-4567'],
    ['+15551234567', '+1 (555) 123-4567'],
    ['15551234567', '+1 (555) 123-4567'],
    ['5551234567', '+1 (555) 123-4567'],
    ['555-123-4567', '+1 (555) 123-4567'],
  ])('%p is shown as %p', (stored, masked) => {
    expect(maskStoredPhone(stored)).toBe(masked);
  });

  it.each([null, undefined, ''])('gives an empty field for %p', (stored) => {
    expect(maskStoredPhone(stored)).toBe('');
  });
});
