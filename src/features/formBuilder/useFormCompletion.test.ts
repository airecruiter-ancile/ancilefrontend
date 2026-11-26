import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FormField } from '@/types/domain';

import { buildDynamicFormSchema } from './dynamicFields';
import { useFormCompletion } from './useFormCompletion';

function field(overrides: Partial<FormField>): FormField {
  return { id: 'f', type: 'text', kind: 'input', label: 'F', required: false, colSpan: 12, ...overrides };
}

// Page 1: Entity ID (required) + Notes (optional); page 2: Signature-like text (required).
const FIELDS = [
  field({ id: 'entity', label: 'Entity ID', required: true }),
  field({ id: 'notes', label: 'Notes' }),
  field({ id: 'sign', label: 'Signature', required: true }),
];
const schema = buildDynamicFormSchema(FIELDS);
const PAGE_1 = ['entity', 'notes'];
const PAGE_2 = ['sign'];

describe('useFormCompletion', () => {
  it('Next is blocked while a required field on this page is empty', () => {
    const { result } = renderHook(() =>
      useFormCompletion(schema, { entity: '', notes: '', sign: '' }, PAGE_1),
    );
    expect(result.current.isPageValid).toBe(false);
    expect(result.current.isFormValid).toBe(false);
  });

  it("Next is allowed once this page is complete, even though a later page isn't", () => {
    const { result } = renderHook(() =>
      useFormCompletion(schema, { entity: 'E-1', notes: '', sign: '' }, PAGE_1),
    );
    expect(result.current.isPageValid).toBe(true);
    expect(result.current.isFormValid).toBe(false);
  });

  it('Submit (last page) is allowed only when the whole form is valid', () => {
    const incomplete = renderHook(() =>
      useFormCompletion(schema, { entity: 'E-1', notes: '', sign: '' }, PAGE_2),
    );
    expect(incomplete.result.current.isPageValid).toBe(false);

    const complete = renderHook(() =>
      useFormCompletion(schema, { entity: 'E-1', notes: '', sign: 'Jane' }, PAGE_2),
    );
    expect(complete.result.current.isPageValid).toBe(true);
    expect(complete.result.current.isFormValid).toBe(true);
  });

  it('an unpaginated form: the page is the whole form', () => {
    const { result } = renderHook(() =>
      useFormCompletion(schema, { entity: 'E-1', notes: '', sign: '' }, null),
    );
    expect(result.current.isPageValid).toBe(false);
  });
});
