import { describe, expect, it } from 'vitest';

import { externalCompanySchema, externalPackageSchema } from './schemas';

// Package Composition Rules (2026-09-29, feature parity with the internal
// onboarding wizard): 0-1 Main package + N Add-on packages, each keeping its
// own independent billing cycle. Pure zod-schema tests, no DOM needed.

// CompanyDetailsStep.tsx's draft-restore bug fix: `companyDisplayName` is a
// cosmetic-only field (never submitted to the backend) so a resumed
// localStorage draft can restore the visible Company box's text even in
// 'existing' mode, where `name` itself is deliberately left undefined.
describe('externalCompanySchema — companyDisplayName (cosmetic, draft-restore only)', () => {
  const baseValid = {
    clientName: 'Acme Co',
    clientEmail: 'acme@example.com',
    contactName: 'Jane Doe',
    contactEmail: 'jane@example.com',
    contactPhone: '+1 (555) 000-0000',
  };

  it('accepts a value for companyDisplayName without affecting validation', () => {
    const result = externalCompanySchema.safeParse({
      ...baseValid,
      companyMode: 'existing',
      companyId: 42,
      companyDisplayName: 'Acme Corporation',
    });
    expect(result.success).toBe(true);
  });

  it('is optional — omitting it entirely still validates (existing mode)', () => {
    const result = externalCompanySchema.safeParse({
      ...baseValid,
      companyMode: 'existing',
      companyId: 42,
    });
    expect(result.success).toBe(true);
  });

  it('is optional — omitting it entirely still validates (new mode, name present)', () => {
    const result = externalCompanySchema.safeParse({
      ...baseValid,
      companyMode: 'new',
      name: 'Brand New Co',
    });
    expect(result.success).toBe(true);
  });

  it('does NOT substitute for the real required fields — companyId is still required in existing mode even with companyDisplayName set', () => {
    const result = externalCompanySchema.safeParse({
      ...baseValid,
      companyMode: 'existing',
      companyDisplayName: 'Acme Corporation',
    });
    expect(result.success).toBe(false);
  });
});

describe('externalCompanySchema — contactPhone', () => {
  const baseValid = {
    companyMode: 'existing' as const,
    companyId: 42,
    clientName: 'Acme Co',
    clientEmail: 'acme@example.com',
    contactName: 'Jane Doe',
    contactEmail: 'jane@example.com',
  };

  // 2026-10-15 — required at the user's explicit request (external /register
  // flow): the Continue button must stay disabled until a phone number is
  // entered, same as the internal wizard's own Company step.
  it('rejects a missing contactPhone', () => {
    const result = externalCompanySchema.safeParse(baseValid);
    expect(result.success).toBe(false);
  });

  it('rejects an empty-string contactPhone', () => {
    const result = externalCompanySchema.safeParse({ ...baseValid, contactPhone: '' });
    expect(result.success).toBe(false);
  });

  // 2026-10-15 bug fix, found live: the old format check counted total
  // characters (including formatting like "+1 (") instead of real digits,
  // so an incomplete number like "+1 (888)" — only 3 digits — passed and
  // let Continue enable with a genuinely unusable phone number.
  it('rejects an incomplete phone number with too few real digits (e.g. "+1 (888)")', () => {
    const result = externalCompanySchema.safeParse({ ...baseValid, contactPhone: '+1 (888)' });
    expect(result.success).toBe(false);
  });

  // 2026-10-29 bug fix, found live: the generic requiredPhoneSchema counted
  // every digit in the raw masked string, including the literal "1" in the
  // PhoneInput mask's own "+1" prefix — so a number with only 6 real
  // national digits typed ("899999") counted as 7 total, clearing the old
  // ">= 7" threshold and letting Continue enable on a visibly incomplete
  // number. Fixed by switching to requiredMaskedPhoneSchema, which strips
  // the "+1" the same way the mask itself does before counting.
  it('rejects an incomplete phone number where the masked "+1" prefix was being miscounted as a real digit (e.g. "+1 (899) 999")', () => {
    const result = externalCompanySchema.safeParse({ ...baseValid, contactPhone: '+1 (899) 999' });
    expect(result.success).toBe(false);
  });

  it('accepts a valid contactPhone', () => {
    const result = externalCompanySchema.safeParse({
      ...baseValid,
      contactPhone: '+1 (555) 000-0000',
    });
    expect(result.success).toBe(true);
  });
});

describe('externalPackageSchema — 0-1 Main + N Add-ons', () => {
  it('accepts a single Main-only selection', () => {
    const result = externalPackageSchema.safeParse({
      selections: [{ key: 'pkg-1:monthly', isMain: true }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts one Main plus multiple Add-ons', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:weekly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('accepts Add-ons only, with zero Main packages selected', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-2:monthly', isMain: false },
        { key: 'pkg-3:weekly', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects more than one package flagged isMain', () => {
    const result = externalPackageSchema.safeParse({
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

  it('accepts selections that do not share one billing cycle — each package keeps its own independent cycle', () => {
    const result = externalPackageSchema.safeParse({
      selections: [
        { key: 'pkg-1:monthly', isMain: true },
        { key: 'pkg-2:annual', isMain: false },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects zero selections', () => {
    const result = externalPackageSchema.safeParse({ selections: [] });
    expect(result.success).toBe(false);
  });
});
