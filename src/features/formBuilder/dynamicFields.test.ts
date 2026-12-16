import { describe, expect, it } from 'vitest';

import type { FormField } from '@/types/domain';

import { dateFieldOrder, datePlaceholder } from './datePicker';
import { buildDynamicFormSchema, dynamicFieldDefault, isFieldVisible } from './dynamicFields';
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

// 2026-11-03 bug fix, found live: a required "I Agree" radio (checkbox with
// options) could be submitted unanswered — only text-like fields honoured
// `required`.
describe('buildDynamicFormSchema — required choice fields', () => {
  const agree = textField({ id: 'agree', type: 'checkbox', label: 'Agreement', required: true, options: ['I Agree'] });
  const tick = textField({ id: 'tick', type: 'checkbox', label: 'Terms', required: true });
  const multi = textField({ id: 'multi', type: 'multicheckbox', label: 'Regions', required: true, options: ['A', 'B'] });
  const schema = buildDynamicFormSchema([agree, tick, multi]);

  it('rejects them when left empty', () => {
    const result = schema.safeParse({ agree: undefined, tick: false, multi: [] });
    expect(result.success).toBe(false);
    const paths = result.success ? [] : result.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['agree', 'tick', 'multi']));
  });

  it('accepts them once answered', () => {
    expect(schema.safeParse({ agree: 'I Agree', tick: true, multi: ['A'] }).success).toBe(true);
  });

  it('leaves the same field types optional when not required', () => {
    const optional = buildDynamicFormSchema([{ ...agree, required: false }, { ...tick, required: false }]);
    expect(optional.safeParse({ agree: undefined, tick: false }).success).toBe(true);
  });
});

// 2026-11-03 — zod skipped the conditional-required check whenever ANY
// field failed (always true on page 1 of a paginated form, since later
// pages are still empty), so a visible required conditional field could be
// left blank and Next would still advance.
describe('buildDynamicFormSchema — required conditional fields', () => {
  const trigger = textField({ id: 'same', type: 'dropdown', label: 'Same as billing?', options: ['Yes', 'No'] });
  const conditional = textField({
    id: 'contact',
    label: 'Recruiting contact',
    required: true,
    dependsOnFieldId: 'same',
    dependsOnValue: 'No',
  });
  const laterPage = textField({ id: 'later', label: 'Page 2 field', required: true });
  const schema = buildDynamicFormSchema([trigger, conditional, laterPage]);

  it('reports a shown, empty required conditional field even while other fields are still empty', () => {
    const result = schema.safeParse({ same: 'No', contact: '', later: '' });
    expect(result.success).toBe(false);
    const paths = result.success ? [] : result.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['contact', 'later']));
  });

  it('does not require it while it is hidden', () => {
    expect(schema.safeParse({ same: 'Yes', contact: '', later: 'filled' }).success).toBe(true);
  });

  it('still returns the cleaned (trimmed) values when valid', () => {
    const result = schema.safeParse({ same: 'No', contact: '  Jane  ', later: ' x ' });
    expect(result.success && result.data).toEqual(
      expect.objectContaining({ contact: 'Jane', later: 'x' }),
    );
  });
});

describe('buildDynamicFormSchema — hidden optional conditional fields', () => {
  // "Is recruiting contact and billing contact same?" → Name / Email / Phone
  // shown only for "No", none of them required.
  const trigger = textField({ id: 'same', type: 'dropdown', label: 'Same as billing?', options: ['Yes', 'No'] });
  const email = textField({
    id: 'email',
    type: 'email',
    label: 'Email',
    required: false,
    dependsOnFieldId: 'same',
    dependsOnValue: 'No',
  });
  const phone = textField({
    id: 'phone',
    type: 'phone',
    label: 'Phone',
    required: false,
    dependsOnFieldId: 'same',
    dependsOnValue: 'No',
  });
  const schema = buildDynamicFormSchema([trigger, email, phone]);

  it('ignores a leftover invalid value in a field that is now hidden', () => {
    // Typed while "No" was selected, then the answer was switched to "Yes".
    expect(schema.safeParse({ same: 'Yes', email: 'not-an-email', phone: '12' }).success).toBe(true);
  });

  it('ignores it while the trigger is still unanswered (hidden too)', () => {
    expect(schema.safeParse({ same: '', email: 'x', phone: '' }).success).toBe(true);
  });

  it('accepts the fields left empty while shown — they are optional', () => {
    expect(schema.safeParse({ same: 'No', email: '', phone: '' }).success).toBe(true);
  });

  it('still checks the format while the field is shown', () => {
    const result = schema.safeParse({ same: 'No', email: 'not-an-email', phone: '' });
    expect(result.success).toBe(false);
    expect(result.success ? [] : result.error.issues.map((i) => i.path[0])).toEqual(['email']);
  });
});

// The published "FedEx P&D Full Service" form on UAT: AO contact fields are
// required; the Recruiting Contact Name/Email/Phone are optional and shown
// only when "Is recruiting contact and billing contact same?" is "No".
describe('buildDynamicFormSchema — recruiting contact switched No → Yes', () => {
  const same = textField({
    id: 'same',
    type: 'checkbox',
    label: 'Is recruiting contact and billing contact same?',
    required: true,
    options: ['Yes', 'No'],
  });
  const aoEmail = textField({ id: 'aoEmail', type: 'email', label: 'Email', required: true });
  const recruit = (id: string, type: FormField['type'], label: string): FormField =>
    textField({ id, type, label, required: false, dependsOnFieldId: 'same', dependsOnValue: 'No' });
  const schema = buildDynamicFormSchema([
    same,
    aoEmail,
    recruit('rName', 'text', 'Name'),
    recruit('rEmail', 'email', 'Email'),
    recruit('rPhone', 'phone', 'Phone'),
  ]);

  it.each([
    ['empty', ''],
    ['never set', undefined],
    ['null', null],
    ['half-typed', 'test@'],
  ])('a Name typed under "No" then hidden by "Yes" does not block — Email/Phone %s', (_case, value) => {
    const result = schema.safeParse({
      same: 'Yes',
      aoEmail: 'william.davis@yopmail.com',
      rName: 'Test Recruiter',
      rEmail: value,
      rPhone: value,
    });
    expect(result.success).toBe(true);
  });

  it('still requires the AO (billing) Email, which is always shown', () => {
    const result = schema.safeParse({ same: 'Yes', aoEmail: '', rName: '', rEmail: '', rPhone: '' });
    expect(result.success ? [] : result.error.issues.map((i) => i.path[0])).toEqual(['aoEmail']);
  });
});

// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md (fbe.UT04–UT06, UT09)
describe('buildDynamicFormSchema — field enhancements', () => {
  function errorFor(field: FormField, value: unknown): string | undefined {
    const result = buildDynamicFormSchema([field]).safeParse({ [field.id]: value });
    return result.success ? undefined : result.error.issues[0]?.message;
  }

  it('applies Min characters to Long text', () => {
    const longText = textField({ type: 'textarea', label: 'About', minLength: 5 });
    expect(errorFor(longText, 'abc')).toBe('About must be at least 5 characters.');
    expect(errorFor(longText, 'abcdef')).toBeUndefined();
  });

  it('checks a phone number’s digits against its bounds, ignoring the country code', () => {
    const phone = textField({ type: 'phone', label: 'Phone', countryCode: '+91', minLength: 10, maxLength: 10 });
    expect(errorFor(phone, '+91 98765 43210')).toBeUndefined();
    expect(errorFor(phone, '+91 12345')).toBe('Phone must have 10 digits.');
  });

  it('allows 7–15 digits when a phone field sets no bounds', () => {
    const phone = textField({ type: 'phone', label: 'Phone' });
    expect(errorFor(phone, '1234567')).toBeUndefined();
    expect(errorFor(phone, '123456')).toBe('Enter a valid phone number for Phone.');
    expect(errorFor(phone, '1234567890123456')).toBe('Enter a valid phone number for Phone.');
  });

  it('words a min/max digit range', () => {
    const phone = textField({ type: 'phone', label: 'Phone', minLength: 8, maxLength: 12 });
    expect(errorFor(phone, '1234567')).toBe('Phone must have between 8 and 12 digits.');
  });

  it('requires an image for every document of a required Image upload field', () => {
    const image = textField({ id: 'docs', type: 'image', label: 'Documents', required: true, options: ['Aadhaar card', 'PAN card'] });
    const one = [{ name: 'Aadhaar card', id: 'u1', fileName: 'a.png', mimeType: 'image/png', size: 1 }];
    expect(errorFor(image, one)).toBe('Upload an image for every document in Documents.');
    expect(errorFor(image, [...one, { ...one[0], name: 'PAN card', id: 'u2' }])).toBeUndefined();
    expect(dynamicFieldDefault(image)).toEqual([]);
  });
});

// Spec: form-builder-field-enhancements.spec.md (fbe.UT15–UT17)
describe('choice fields — stored values, selection bounds, Single choice', () => {
  function errorFor(fields: FormField[], values: Record<string, unknown>): string | undefined {
    const result = buildDynamicFormSchema(fields).safeParse(values);
    return result.success ? undefined : result.error.issues[0]?.message;
  }

  it('checks the number of selections against Min/Max selections', () => {
    const multi = textField({ id: 'm', type: 'multiselect', label: 'Skills', options: ['A', 'B', 'C', 'D'], minLength: 2, maxLength: 3 });
    expect(errorFor([multi], { m: ['a'] })).toBe('Select between 2 and 3 options for Skills.');
    expect(errorFor([multi], { m: ['a', 'b'] })).toBeUndefined();
    expect(errorFor([multi], { m: ['a', 'b', 'c', 'd'] })).toBe('Select between 2 and 3 options for Skills.');
    // Optional and left empty — the bounds only apply once something is picked.
    expect(errorFor([multi], { m: [] })).toBeUndefined();
  });

  it('words a one-sided bound', () => {
    const multi = textField({ id: 'm', type: 'multicheckbox', label: 'Days', options: ['Mon', 'Tue'], minLength: 2 });
    expect(errorFor([multi], { m: ['mon'] })).toBe('Select at least 2 options for Days.');
  });

  it('defaults a Single choice field to its default stored value and requires a pick', () => {
    const radio = textField({ id: 'r', type: 'radio', label: 'Shift', required: true, options: ['Day', 'Night'], optionValues: ['day', 'night'], defaultOption: 'night' });
    expect(dynamicFieldDefault(radio)).toBe('night');
    expect(dynamicFieldDefault({ ...radio, defaultOption: 'Night' })).toBe('');
    expect(errorFor([radio], { r: '' })).toBe('Shift is required');
    expect(errorFor([radio], { r: 'day' })).toBeUndefined();
  });

  it('shows a dependent field when a Single choice trigger saves the matching stored value', () => {
    const radio = textField({ id: 'r', type: 'radio', label: 'Same as billing?', options: ['Yes', 'No'], optionValues: ['yes', 'no'] });
    const dependent = textField({ id: 'd', label: 'Other contact', dependsOnFieldId: 'r', dependsOnValue: 'no' });
    expect(isFieldVisible(dependent, [radio, dependent], { r: 'no' })).toBe(true);
    expect(isFieldVisible(dependent, [radio, dependent], { r: 'yes' })).toBe(false);
  });
});

describe('Date answers', () => {
  const date = textField({ id: 'dob', type: 'date', label: 'Date of birth', required: true });
  const schema = buildDynamicFormSchema([date]);
  // The box's own order in this browser (MM/DD/YYYY in en-US, DD/MM/YYYY in en-IN / en-GB).
  const pattern = datePlaceholder(dateFieldOrder());
  const messages = (value: string): string[] => {
    const result = schema.safeParse({ dob: value });
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('an unfinished date says "Enter a valid date (<pattern>)", not "required"', () => {
    expect(messages('03/08/')).toEqual([`Enter a valid date (${pattern})`]);
    expect(messages('05/03/198')).toEqual([`Enter a valid date (${pattern})`]);
  });

  it('only a real stored date (YYYY-MM-DD) passes', () => {
    expect(messages('1988-12-24')).toEqual([]);
    expect(messages('1988-02-30')).toEqual([`Enter a valid date (${pattern})`]);
    expect(messages('0225266262626262')).toEqual([`Enter a valid date (${pattern})`]);
  });

  it('an empty required date is still "required"', () => {
    expect(messages('')).toHaveLength(1);
    expect(messages('')[0]).not.toMatch(/valid date/);
  });
});

