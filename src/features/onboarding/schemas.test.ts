import { describe, expect, it } from 'vitest';

import { companySchema, packageSchema } from './schemas';

// Client Email Address vs. User Email must not collide — mirrors the
// backend's IsNotEqualTo check on the same two fields (2026-09-08,
// user-reported screenshot: both fields submitted with the identical
// address). Pure zod-schema tests, no DOM needed.

const validNewCompany = {
  companyMode: 'new' as const,
  name: 'Acme Corp',
  clientName: 'Acme AO',
  clientEmail: 'ao@acme.com',
  contactName: 'Jane Doe',
  contactEmail: 'jane@acme.com',
};

describe('companySchema — clientEmail vs contactEmail', () => {
  it('rejects a clientEmail identical to contactEmail, flagging both fields', () => {
    const result = companySchema.safeParse({ ...validNewCompany, clientEmail: 'jane@acme.com' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const clientIssue = result.error.issues.find((i) => i.path.join('.') === 'clientEmail');
      const contactIssue = result.error.issues.find((i) => i.path.join('.') === 'contactEmail');
      expect(clientIssue?.message).toBe('Client email must be different from the user email.');
      expect(contactIssue?.message).toBe('Client email must be different from the user email.');
    }
  });

  it('rejects a case/whitespace-only difference', () => {
    const result = companySchema.safeParse({ ...validNewCompany, clientEmail: '  Jane@Acme.com  ' });
    expect(result.success).toBe(false);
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
