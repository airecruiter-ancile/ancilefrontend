// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md (fbe.UT13, fbe.UT14)
import { describe, expect, it } from 'vitest';

import type { FormField } from '@/types/domain';

import { fieldOptionEntries, optionLabelFor, optionValueSlug } from './optionValues';

function dropdown(overrides: Partial<FormField> = {}): FormField {
  return { id: 'd', type: 'dropdown', kind: 'input', label: 'Choose', required: false, colSpan: 12, ...overrides };
}

describe('optionValueSlug', () => {
  it('lowercases and joins words with dashes', () => {
    expect(optionValueSlug('Yes')).toBe('yes');
    expect(optionValueSlug('  Yes, please! ')).toBe('yes-please');
    expect(optionValueSlug('Full-time / Part-time')).toBe('full-time-part-time');
  });

  it('keeps non-Latin letters', () => {
    expect(optionValueSlug('हाँ')).toBe('हाँ');
  });
});

describe('fieldOptionEntries', () => {
  it('uses the label as the value when none are stored (existing dropdowns)', () => {
    expect(fieldOptionEntries(dropdown({ options: ['Yes', 'No'] }))).toEqual([
      { label: 'Yes', value: 'Yes' },
      { label: 'No', value: 'No' },
    ]);
  });

  it('pairs each label with its stored value', () => {
    expect(fieldOptionEntries(dropdown({ options: ['Yes', 'No'], optionValues: ['yes', ''] }))).toEqual([
      { label: 'Yes', value: 'yes' },
      { label: 'No', value: 'No' },
    ]);
  });
});

describe('optionLabelFor', () => {
  it('finds the label for a stored value, or returns the value unchanged', () => {
    const field = dropdown({ options: ['Yes', 'No'], optionValues: ['yes', 'no'] });
    expect(optionLabelFor(field, 'yes')).toBe('Yes');
    expect(optionLabelFor(field, 'maybe')).toBe('maybe');
  });
});
