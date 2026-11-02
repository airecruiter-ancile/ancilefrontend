import { describe, expect, it } from 'vitest';

import {
  resolveAutofillValue,
  resolveAutofillValueByLabel,
  resolveFieldAutofillValue,
  resolveHiddenAlternateContactValue,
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

  it.each(['Name', 'Full Name', 'Contact Name', 'Primary Contact Name', 'AO Contact Name'])(
    'maps the person-name label %s to the primary contact',
    (label) => {
      expect(resolveAutofillValueByLabel(label, SOURCE)).toBe('Jane Doe');
    },
  );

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

  it('fills an untagged "Name" from the client name when there is no separate contact name', () => {
    const websiteCheckout: AutofillSource = { clientName: 'Salem Testing', contactName: '' };
    expect(resolveFieldAutofillValue({ requirementCodes: [], label: 'Name' }, websiteCheckout)).toBe(
      'Salem Testing',
    );
  });

  it('falls back to the label when the field carries an unrecognized tag', () => {
    expect(resolveFieldAutofillValue({ requirementCodes: ['AO_NAME'], label: 'Name' }, SOURCE)).toBe(
      'Jane Doe',
    );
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

// 2026-10-26 — "is recruiting contact the same as billing/AO contact?"
// fields: when the trigger is answered Yes (hidden the alternate-contact
// section it guards), the already-known billing/AO contact should be
// submitted under those hidden fields instead of nothing.
describe('resolveHiddenAlternateContactValue', () => {
  const sameAsTrigger = { label: 'Is recruiting contact and billing contact same?', dependsOnValue: undefined };

  it('copies the matching contact field (Name/Email/Phone) when the trigger answered Yes', () => {
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Name' },
        sameAsTrigger,
        'Yes',
        SOURCE,
      ),
    ).toBe('Jane Doe');
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Email' },
        sameAsTrigger,
        'Yes',
        SOURCE,
      ),
    ).toBe('jane@example.com');
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Phone' },
        sameAsTrigger,
        'Yes',
        SOURCE,
      ),
    ).toBe('+1 555 000 1111');
  });

  it('returns undefined when the trigger value is empty/unanswered — nothing to copy yet', () => {
    expect(
      resolveHiddenAlternateContactValue({ label: 'Recruiting Contact Name' }, sameAsTrigger, '', SOURCE),
    ).toBeUndefined();
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Name' },
        sameAsTrigger,
        undefined,
        SOURCE,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when there's no trigger at all", () => {
    expect(
      resolveHiddenAlternateContactValue({ label: 'Recruiting Contact Name' }, undefined, 'Yes', SOURCE),
    ).toBeUndefined();
  });

  it('returns undefined when the trigger label does not look like a "same as" question', () => {
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Name' },
        { label: 'Do you need a terminal address?', dependsOnValue: undefined },
        'Yes',
        SOURCE,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when the hidden field label has no recognized Name/Email/Phone suffix', () => {
    expect(
      resolveHiddenAlternateContactValue(
        { label: 'Recruiting Contact Department' },
        sameAsTrigger,
        'Yes',
        SOURCE,
      ),
    ).toBeUndefined();
  });
});
