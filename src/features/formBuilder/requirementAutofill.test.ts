import { describe, expect, it } from 'vitest';

import {
  resolveAutofillValue,
  resolveAutofillValueByLabel,
  resolveFieldAutofillValue,
  type AutofillSource,
} from './requirementAutofill';

const SOURCE: AutofillSource = {
  contactName: 'Jane Doe',
  contactEmail: 'jane@example.com',
  contactPhone: '+1 555 000 1111',
  clientName: 'Acme Client',
  clientEmail: 'client@example.com',
  companyName: 'Acme Corp',
  billingEmail: 'billing@example.com',
};

describe('resolveAutofillValue (tag-based)', () => {
  it.each([
    ['CONTACT_NAME', 'Jane Doe'],
    ['CONTACT_EMAIL', 'jane@example.com'],
    ['CONTACT_PHONE', '+1 555 000 1111'],
    ['CLIENT_NAME', 'Acme Client'],
    ['CLIENT_EMAIL', 'client@example.com'],
    ['COMPANY_NAME', 'Acme Corp'],
    ['BILL_EMAIL', 'billing@example.com'],
    ['BILLING_EMAIL', 'billing@example.com'],
  ] as const)('maps %s to the matching source field', (code, expected) => {
    expect(resolveAutofillValue(code, SOURCE)).toBe(expected);
  });

  it('is case-insensitive and trims whitespace', () => {
    expect(resolveAutofillValue('  contact_email  ', SOURCE)).toBe('jane@example.com');
    expect(resolveAutofillValue('Contact_Email', SOURCE)).toBe('jane@example.com');
  });

  it('returns undefined for an unmapped code (e.g. BILL_NAME — deliberately not mapped)', () => {
    expect(resolveAutofillValue('BILL_NAME', SOURCE)).toBeUndefined();
    expect(resolveAutofillValue('SOME_UNKNOWN_CODE', SOURCE)).toBeUndefined();
  });

  it('returns undefined for null/undefined/empty requirement codes', () => {
    expect(resolveAutofillValue(null, SOURCE)).toBeUndefined();
    expect(resolveAutofillValue(undefined, SOURCE)).toBeUndefined();
    expect(resolveAutofillValue('', SOURCE)).toBeUndefined();
  });

  it('returns undefined when the mapped source field itself is empty', () => {
    expect(resolveAutofillValue('CONTACT_PHONE', { contactName: 'Jane' })).toBeUndefined();
  });
});

describe('resolveAutofillValueByLabel (untagged fallback)', () => {
  it.each([
    ['Company Name', 'Acme Corp'],
    ['Company', 'Acme Corp'],
    ['Organisation', 'Acme Corp'],
    ['Organization', 'Acme Corp'],
    ['Client Name', 'Acme Client'],
    ['Client Email', 'client@example.com'],
    ['Client Email Address', 'client@example.com'],
    ['Email', 'jane@example.com'],
    ['Email Address', 'jane@example.com'],
    ['Phone', '+1 555 000 1111'],
    ['Phone Number', '+1 555 000 1111'],
    ['Mobile', '+1 555 000 1111'],
    ['Billing Email', 'billing@example.com'],
    ['Billing Email Address', 'billing@example.com'],
  ])('maps label %s to the matching source field', (label, expected) => {
    expect(resolveAutofillValueByLabel(label, SOURCE)).toBe(expected);
  });

  it('a bare "Name" label is deliberately left unmapped (ambiguous: client vs contact)', () => {
    expect(resolveAutofillValueByLabel('Name', SOURCE)).toBeUndefined();
    expect(resolveAutofillValueByLabel('Contact Name', SOURCE)).toBeUndefined();
  });

  it('is normalized the same way as fieldDedup (case/punctuation/whitespace insensitive)', () => {
    expect(resolveAutofillValueByLabel('  COMPANY   NAME! ', SOURCE)).toBe('Acme Corp');
  });

  it('returns undefined for an unrecognized label', () => {
    expect(resolveAutofillValueByLabel('Favorite Color', SOURCE)).toBeUndefined();
  });
});

describe('resolveFieldAutofillValue (combined: tags first, label fallback)', () => {
  it('prefers the requirement tag over the label when both would match differently', () => {
    expect(
      resolveFieldAutofillValue({ requirementCodes: ['CLIENT_EMAIL'], label: 'Email' }, SOURCE),
    ).toBe('client@example.com');
  });

  it('falls back to label matching when there is no requirement tag', () => {
    expect(resolveFieldAutofillValue({ requirementCodes: [], label: 'Phone' }, SOURCE)).toBe(
      '+1 555 000 1111',
    );
  });

  it('returns undefined when neither the tag nor the label match anything', () => {
    expect(
      resolveFieldAutofillValue({ requirementCodes: ['UNKNOWN'], label: 'Favorite Color' }, SOURCE),
    ).toBeUndefined();
  });

  it('tries each tag in order and uses the first that matches', () => {
    expect(
      resolveFieldAutofillValue(
        { requirementCodes: ['UNKNOWN', 'CLIENT_EMAIL'], label: 'Ignored' },
        SOURCE,
      ),
    ).toBe('client@example.com');
  });
});
