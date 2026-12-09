// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md (fbe.UT07)
import { describe, expect, it } from 'vitest';

import { joinPhoneValue, phoneDigitBounds, phoneDigitCount, splitPhoneValue } from './phoneField';

describe('phone value helpers', () => {
  it('joins the country code in front of the number', () => {
    expect(joinPhoneValue('98765 43210', '+91')).toBe('+91 98765 43210');
    expect(joinPhoneValue('98765 43210', null)).toBe('98765 43210');
    expect(joinPhoneValue('   ', '+91')).toBe('');
  });

  it('splits a saved value back into the number part', () => {
    expect(splitPhoneValue('+91 98765 43210', '+91')).toBe('98765 43210');
    expect(splitPhoneValue('+9198765', '+91')).toBe('98765');
    // A value saved before the field had a code (or autofilled) stays as typed.
    expect(splitPhoneValue('(555) 318-9204', '+1')).toBe('(555) 318-9204');
    expect(splitPhoneValue('+44 20 7946', null)).toBe('+44 20 7946');
  });

  it('counts only the digits of the number part', () => {
    expect(phoneDigitCount('+91 98765-43210', '+91')).toBe(10);
    expect(phoneDigitCount('(555) 318-9204', '+1')).toBe(10);
    expect(phoneDigitCount('+44 20 7946 0958', null)).toBe(12);
  });

  it('defaults to 7–15 digits when no bounds are set', () => {
    expect(phoneDigitBounds({})).toEqual({ min: 7, max: 15 });
    expect(phoneDigitBounds({ minLength: 10, maxLength: 10 })).toEqual({ min: 10, max: 10 });
    expect(phoneDigitBounds({ minLength: 8 })).toEqual({ min: 8, max: 15 });
  });
});
