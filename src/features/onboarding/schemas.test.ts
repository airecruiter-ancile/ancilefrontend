import { describe, expect, it } from 'vitest';

import { companySchema, packageSchema } from './schemas';

// clientEmail no longer needs to differ from contactEmail — a client can
// legitimately be their own primary user (rule removed, see this session's
// prompt_history.md entry). Kept here as a plain required-field schema test.

// 2026-10-29 — internal onboarding no longer offers a "New Company" mode;
// companyMode is a fixed literal ('existing') and companyId is always
// required. Named `validNewCompany` only because it predates that change —
// kept to avoid a mechanical rename touching every test below.
const validNewCompany = {
  companyMode: 'existing' as const,
  companyId: 1,
  name: 'Acme Corp',
  clientName: 'Acme AO',
  clientEmail: 'ao@acme.com',
  contactName: 'Jane Doe',
  contactEmail: 'jane@acme.com',
  contactPhone: '+1 (555) 000-0000',
};

describe('companySchema — clientEmail', () => {
  it('accepts a clientEmail identical to contactEmail — a client can be their own user', () => {
    const result = companySchema.safeParse({ ...validNewCompany, clientEmail: 'jane@acme.com' });
    expect(result.success).toBe(true);
  });

  it('accepts a distinct clientEmail', () => {
    const result = companySchema.safeParse({ ...validNewCompany, clientEmail: 'billing@acme.com' });
    expect(result.success).toBe(true);
  });

  it('rejects a missing clientEmail (required field, 2026-10-04)', () => {
    const withoutClientEmail: Record<string, unknown> = { ...validNewCompany };
    delete withoutClientEmail.clientEmail;
    const result = companySchema.safeParse(withoutClientEmail);
    expect(result.success).toBe(false);
  });

  it('rejects a missing clientName (required field, 2026-10-04)', () => {
    const withoutClientName: Record<string, unknown> = { ...validNewCompany };
    delete withoutClientName.clientName;
    const result = companySchema.safeParse(withoutClientName);
    expect(result.success).toBe(false);
  });
});

describe('companySchema — companyMode / companyId (2026-10-29, "New Company" removed)', () => {
  it('rejects a missing companyId — internal onboarding has no "New Company" mode to fall back to', () => {
    const withoutCompanyId: Record<string, unknown> = { ...validNewCompany };
    delete withoutCompanyId.companyId;
    const result = companySchema.safeParse(withoutCompanyId);
    expect(result.success).toBe(false);
  });

  it('rejects companyMode: "new" — no longer a valid value', () => {
    const result = companySchema.safeParse({ ...validNewCompany, companyMode: 'new' });
    expect(result.success).toBe(false);
  });

  it('accepts a fully-filled form with a real companyId', () => {
    const result = companySchema.safeParse(validNewCompany);
    expect(result.success).toBe(true);
  });
});

describe('companySchema — contactPhone', () => {
  it('rejects a missing contactPhone (required field, 2026-10-14 — Next must stay disabled with no phone)', () => {
    const withoutContactPhone: Record<string, unknown> = { ...validNewCompany };
    delete withoutContactPhone.contactPhone;
    const result = companySchema.safeParse(withoutContactPhone);
    expect(result.success).toBe(false);
  });

  it('rejects an empty-string contactPhone', () => {
    const result = companySchema.safeParse({ ...validNewCompany, contactPhone: '' });
    expect(result.success).toBe(false);
  });

  // 2026-10-15 bug fix, found live: the old format check counted total
  // characters (including formatting like "+1 (") instead of real digits,
  // so an incomplete number like "+1 (888)" — only 3 digits — passed and
  // let Continue/Next enable with a genuinely unusable phone number.
  it('rejects an incomplete phone number with too few real digits (e.g. "+1 (888)")', () => {
    const result = companySchema.safeParse({ ...validNewCompany, contactPhone: '+1 (888)' });
    expect(result.success).toBe(false);
  });

  // 2026-10-29 bug fix, found live: the generic requiredPhoneSchema counted
  // every digit in the raw masked string, including the literal "1" in the
  // PhoneInput mask's own "+1" prefix — so a number with only 6 real
  // national digits typed ("899999") counted as 7 total (the mask's "1"
  // plus 6 real ones), clearing the old ">= 7" threshold and letting
  // Next/Continue enable on a visibly incomplete number. Fixed by switching
  // this field to requiredMaskedPhoneSchema, which strips the "+1" the same
  // way the mask itself does before counting, and requires the full 10
  // national digits the mask always produces once complete.
  it('rejects an incomplete phone number where the masked "+1" prefix was being miscounted as a real digit (e.g. "+1 (899) 999")', () => {
    const result = companySchema.safeParse({ ...validNewCompany, contactPhone: '+1 (899) 999' });
    expect(result.success).toBe(false);
  });

  it('accepts a valid contactPhone', () => {
    const result = companySchema.safeParse(validNewCompany);
    expect(result.success).toBe(true);
  });
});

// Package Composition Rules (2026-09-28): 0-1 Main package + N Add-on
// packages, all sharing one billing cycle — mirrors the backend's
// assertAtMostOneMainSubscription/assertSharedBillingCycle guards.
describe('packageSchema — 0-1 Main + N Add-ons', () => {
  it('accepts a single Main-only selection', () => {
    const result = packageSchema.safeParse({
      selections: [{ key: 'pkg-1:monthly', isMain: true }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts one Main plus multiple Add-ons sharing the same cycle', () => {
    const result = packageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:monthly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('accepts Add-ons only, with zero Main packages selected', () => {
    const result = packageSchema.safeParse({
      selections: [
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:monthly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects more than one package flagged isMain', () => {
    const result = packageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:monthly', isMain: true },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Only one package may be the Main package.');
    }
  });

  it('2026-09-28: allows selections that do NOT share one billing cycle — each package keeps its own independent cycle', () => {
    const result = packageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:annual', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects zero selections', () => {
    const result = packageSchema.safeParse({ selections: [] });
    expect(result.success).toBe(false);
  });
});
