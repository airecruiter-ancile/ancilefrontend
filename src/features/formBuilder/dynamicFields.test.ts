import { describe, expect, it } from 'vitest';

import type { FormField } from '@/types/domain';

import { dynamicFieldDefault } from './dynamicFields';
import type { AutofillSource } from './requirementAutofill';

const SOURCE: AutofillSource = {
  contactName: 'Jane Doe',
  contactEmail: 'jane@example.com',
  contactPhone: '+1 555 000 1111',
  clientName: 'Acme Client',
  clientEmail: 'client@example.com',
  companyName: 'Acme Corp',
  billingEmail: 'billing@example.com',
};

function textField(overrides: Partial<FormField> = {}): FormField {
  return {
    id: 'f1',
    type: 'text',
    kind: 'input',
    label: 'Email',
    required: false,
    colSpan: 6,
    ...overrides,
  };
}

describe('dynamicFieldDefault', () => {
  it('autofills a normal (non-conditional) text field from the bare-label fallback', () => {
    expect(dynamicFieldDefault(textField({ label: 'Email' }), SOURCE)).toBe('jane@example.com');
  });

  it('autofills a normal field from an explicit requirement tag', () => {
    expect(
      dynamicFieldDefault(textField({ label: 'Anything', requirementCodes: ['CLIENT_EMAIL'] }), SOURCE),
    ).toBe('client@example.com');
  });

  // 2026-10-26 bug fix, found live: a conditionally-visible field (e.g.
  // "Recruiting Contact Email", shown only when its own "same as billing
  // contact?" trigger is answered No) used to still match the generic
  // bare-label fallback table and silently start pre-filled with the
  // PRIMARY contact's own email — wrong, since that section exists
  // specifically because it's meant to be a DIFFERENT person. Only an
  // explicit Requirement Code tag should still autofill a conditional
  // field.
  describe('conditionally-visible fields (dependsOnFieldId set)', () => {
    it('does NOT autofill from the bare-label fallback, even when the label matches', () => {
      const field = textField({ label: 'Email', dependsOnFieldId: 'trigger-1', dependsOnValue: 'No' });
      expect(dynamicFieldDefault(field, SOURCE)).toBe('');
    });

    // 2026-11-02 — tags no longer autofill a conditional field either: the
    // "No" branch of "Is recruiting contact same as billing contact?" was
    // opening pre-filled with the billing contact via CONTACT_* tags.
    it('does NOT autofill from a requirement tag either', () => {
      const field = textField({
        label: 'Name',
        dependsOnFieldId: 'trigger-1',
        dependsOnValue: 'No',
        requirementCodes: ['CONTACT_NAME'],
      });
      expect(dynamicFieldDefault(field, SOURCE)).toBe('');
    });

    it('a non-conditional sibling field with the exact same label is unaffected', () => {
      const conditional = textField({ label: 'Phone', dependsOnFieldId: 'trigger-1', dependsOnValue: 'No' });
      const plain = textField({ id: 'f2', label: 'Phone' });
      expect(dynamicFieldDefault(conditional, SOURCE)).toBe('');
      expect(dynamicFieldDefault(plain, SOURCE)).toBe('+1 555 000 1111');
    });
  });

  it('never autofills a signature or file field, conditional or not', () => {
    expect(dynamicFieldDefault(textField({ type: 'signature', label: 'Email' }), SOURCE)).toBeUndefined();
    expect(dynamicFieldDefault(textField({ type: 'file', label: 'Email' }), SOURCE)).toBeUndefined();
  });
});
