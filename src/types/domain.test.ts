// Spec: ancilefrontend/.ai-context/specs/form-builder.spec.md
// Task: form-builder.T04 — kind: 'input' | 'display' discriminator, derived from `type`
// ACs:  form-builder.AC4 (existing 10 input types are unaffected — default to 'input')
//
// RED PHASE — `getFieldKind` does not exist yet on first run (TS2305 module has no
// exported member 'getFieldKind'). domain.ts changes turn this GREEN.

import { describe, expect, it } from 'vitest';

import { getFieldKind, type FormFieldType } from './domain';

const EXISTING_INPUT_TYPES: FormFieldType[] = [
  'text',
  'number',
  'email',
  'phone',
  'date',
  'dropdown',
  'multiselect',
  'checkbox',
  'textarea',
  'file',
];

const NEW_DISPLAY_TYPES: FormFieldType[] = ['heading', 'subheading', 'paragraph'];

describe('getFieldKind (form-builder.T04)', () => {
  it.each(EXISTING_INPUT_TYPES)('returns "input" for the existing type %s (form-builder.AC4)', (type) => {
    expect(getFieldKind(type)).toBe('input');
  });

  it.each(NEW_DISPLAY_TYPES)('returns "display" for the new layout type %s', (type) => {
    expect(getFieldKind(type)).toBe('display');
  });
});
