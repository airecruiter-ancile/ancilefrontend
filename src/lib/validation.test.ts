import { describe, expect, it } from 'vitest';

import { displayNameSchema, normalizeDisplayName } from './validation';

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
