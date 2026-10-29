import { describe, expect, it } from 'vitest';

import { displayNameSchema, normalizeDisplayName, requiredMaskedPhoneSchema } from './validation';

describe('normalizeDisplayName', () => {
  it('title-cases a lowercase name', () => {
    expect(normalizeDisplayName('test product 11111')).toBe('Test Product 11111');
  });

  it('title-cases a fully-uppercase name', () => {
    expect(normalizeDisplayName('JOHN SMITH')).toBe('John Smith');
  });

  it('trims leading and trailing whitespace', () => {
    expect(normalizeDisplayName('  Acme Corp  ')).toBe('Acme Corp');
  });

  it('collapses multiple internal spaces to one', () => {
    expect(normalizeDisplayName('Acme    Corp')).toBe('Acme Corp');
  });

  it('handles leading/trailing/internal whitespace together', () => {
    expect(normalizeDisplayName('  AI   recruiter  ')).toBe('Ai Recruiter');
  });

  it('is idempotent on an already-correct name', () => {
    expect(normalizeDisplayName('Acme Corp')).toBe('Acme Corp');
  });

  it('empty or whitespace-only input normalizes to an empty string', () => {
    expect(normalizeDisplayName('')).toBe('');
    expect(normalizeDisplayName('   ')).toBe('');
  });
});

describe('displayNameSchema', () => {
  it('normalizes the value on parse', () => {
    const result = displayNameSchema().safeParse('  test   product  ');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('Test Product');
  });

  it('rejects whitespace-only input as empty (default minLength 1)', () => {
    const result = displayNameSchema('Product name is required').safeParse('   ');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Product name is required');
  });

  it('respects a custom minLength (e.g. staff full name)', () => {
    const schema = displayNameSchema('Full name is required', 2);
    expect(schema.safeParse('a').success).toBe(false);
    expect(schema.safeParse('ab').success).toBe(true);
  });
});

describe('requiredMaskedPhoneSchema (2026-10-29 bug fix)', () => {
  it('rejects empty/missing values', () => {
    expect(requiredMaskedPhoneSchema.safeParse('').success).toBe(false);
  });

  it('rejects a number with fewer than 10 real national digits, even when the masked "+1" prefix pads the raw digit count past the old threshold', () => {
    // "899999" = 6 real national digits; the old generic requiredPhoneSchema
    // counted the mask's own "+1" as a 7th digit and wrongly passed this.
    expect(requiredMaskedPhoneSchema.safeParse('+1 (899) 999').success).toBe(false);
  });

  it('rejects a number with only 3 real national digits (e.g. "+1 (888)")', () => {
    expect(requiredMaskedPhoneSchema.safeParse('+1 (888)').success).toBe(false);
  });

  it('accepts a complete 10-digit masked number', () => {
    expect(requiredMaskedPhoneSchema.safeParse('+1 (555) 123-4567').success).toBe(true);
  });

  it('rejects a value with 10 digits but NOT from the mask prefix stripped correctly (sanity: still requires exactly 10 national digits)', () => {
    // 9 national digits only — one short of complete.
    expect(requiredMaskedPhoneSchema.safeParse('+1 (555) 123-456').success).toBe(false);
  });
});
