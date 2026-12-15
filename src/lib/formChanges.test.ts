// Spec: ancilefrontend/.ai-context/specs/save-unchanged-disabled.spec.md — AC1–AC3

import { describe, expect, it } from 'vitest';

import { hasChanges } from './formChanges';

describe('hasChanges (save-unchanged-disabled.AC1–AC3)', () => {
  it('is false for the values the form opened with', () => {
    const initial = { name: 'Int Test', roles: ['Product Manager'], active: true, limit: 5 };
    expect(hasChanges(initial, { ...initial, roles: [...initial.roles] })).toBe(false);
  });

  it('is true once any value differs', () => {
    const initial = { name: 'Int Test', active: true, limit: 5 };
    expect(hasChanges(initial, { ...initial, name: 'Int Test 2' })).toBe(true);
    expect(hasChanges(initial, { ...initial, active: false })).toBe(true);
    expect(hasChanges(initial, { ...initial, limit: 6 })).toBe(true);
  });

  it('counts a change of letter case as a change, but not retyping the same text', () => {
    expect(hasChanges({ name: 'Int Test' }, { name: 'Int Test' })).toBe(false);
    expect(hasChanges({ name: 'Int Test' }, { name: 'INT TEST' })).toBe(true);
  });

  it('ignores leading/trailing whitespace in text', () => {
    expect(hasChanges({ name: 'Int Test' }, { name: '  Int Test ' })).toBe(false);
  });

  it('treats empty text, null, undefined and an empty number input as the same', () => {
    expect(hasChanges({ a: null, b: undefined, c: '' }, { a: '', b: '  ', c: null })).toBe(false);
    expect(hasChanges({ price: undefined }, { price: Number.NaN })).toBe(false);
    expect(hasChanges({ a: null }, { a: 'x' })).toBe(true);
    expect(hasChanges({ a: '' }, { a: 0 })).toBe(true);
  });

  it('treats a number input’s text and the stored number as the same', () => {
    expect(hasChanges({ price: 2400 }, { price: '2400' })).toBe(false);
    expect(hasChanges({ price: 2400 }, { price: ' 2400.00 ' })).toBe(false);
    expect(hasChanges({ price: 2400 }, { price: '2500' })).toBe(true);
    expect(hasChanges({ price: 2400 }, { price: 'abc' })).toBe(true);
  });

  it('ignores the order of a list of picks', () => {
    expect(hasChanges({ ids: ['a', 'b', 'c'] }, { ids: ['c', 'a', 'b'] })).toBe(false);
    expect(hasChanges({ ids: ['a', 'b'] }, { ids: ['a', 'c'] })).toBe(true);
    expect(hasChanges({ ids: ['a', 'b'] }, { ids: ['a', 'b', 'b'] })).toBe(true);
  });

  it('compares nested rows, also regardless of their order', () => {
    const rows = [
      { productId: 'p1', featureIds: ['f1', 'f2'], isRequired: true },
      { productId: 'p2', featureIds: [], isRequired: false },
    ];
    const reordered = [
      { productId: 'p2', featureIds: [], isRequired: false },
      { productId: 'p1', featureIds: ['f2', 'f1'], isRequired: true },
    ];
    expect(hasChanges({ rows }, { rows: reordered })).toBe(false);
    expect(
      hasChanges({ rows }, { rows: [{ ...rows[0], featureIds: ['f1'] }, rows[1]] }),
    ).toBe(true);
  });

  it('counts a missing key as empty', () => {
    expect(hasChanges({ a: 'x', b: '' }, { a: 'x' })).toBe(false);
    expect(hasChanges({ a: 'x' }, { a: 'x', b: 'y' })).toBe(true);
  });

  it('compares non-plain objects (files, dates) by identity or time, not by their keys', () => {
    const file = new File(['x'], 'a.png');
    expect(hasChanges({ f: file }, { f: file })).toBe(false);
    expect(hasChanges({ f: file }, { f: new File(['y'], 'b.png') })).toBe(true);
    expect(hasChanges({ d: new Date('2026-01-01') }, { d: new Date('2026-01-01') })).toBe(false);
    expect(hasChanges({ d: new Date('2026-01-01') }, { d: new Date('2026-01-02') })).toBe(true);
  });
});
