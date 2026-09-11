// Spec: ancilefrontend/.ai-context/specs/staff-admin.spec.md
// Revision: AC3_REV1 — remove hardcoded email-domain restriction
//
// Confirms the form's Zod schema accepts any structurally valid email
// (no @ancile.com-only restriction), matching the backend's CreateStaffDto.

import { describe, expect, it } from 'vitest';

import { schema } from './StaffFormDialog';

const base = {
  fullName: 'Jane Doe',
  department: 'Sales' as const,
  roles: ['Sales'],
  status: 'active' as const,
  assignedClientIds: [],
};

describe('StaffFormDialog schema — email validation (staff-admin.AC3_REV1)', () => {
  it('accepts an email on any domain', () => {
    expect(schema.safeParse({ ...base, email: 'ancile.one@outlook.com' }).success).toBe(true);
  });

  it('still rejects a structurally invalid email', () => {
    expect(schema.safeParse({ ...base, email: 'not-an-email' }).success).toBe(false);
  });
});
