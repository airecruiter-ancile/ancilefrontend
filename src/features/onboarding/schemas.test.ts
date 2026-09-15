import { describe, expect, it } from 'vitest';

import { companySchema } from './schemas';

// Client Email Address vs. User Email must not collide — mirrors the
// backend's IsNotEqualTo check on the same two fields (2026-09-08,
// user-reported screenshot: both fields submitted with the identical
// address). Pure zod-schema tests, no DOM needed.

const validNewCompany = {
  companyMode: 'new' as const,
  name: 'Acme Corp',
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

  it('accepts no clientEmail at all (optional field)', () => {
    const result = companySchema.safeParse({ ...validNewCompany });
    expect(result.success).toBe(true);
  });
});
