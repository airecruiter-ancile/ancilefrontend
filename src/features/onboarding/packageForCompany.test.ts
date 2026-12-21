import { describe, expect, it } from 'vitest';

import { companyKeyOf, dropStalePackage, withPackage } from './packageForCompany';

import type { OnboardingDraft } from './types';

// 2026-12-20, UAT: pick packages, go back to Company, switch to another
// company (or client), go forward again — the old Main / Add-on picks were
// still selected. Packages (and Billing, which follows them) belong to the
// company / client they were chosen for.

const company = (companyId: number, existingClientId?: string) =>
  ({ companyId, ...(existingClientId && { existingClientId }) }) as OnboardingDraft['company'];
const pkg = { selections: [{ key: 'plan-1:monthly', isMain: true }] } as unknown as OnboardingDraft['package'];
const billing = { billingEmail: 'billing@acme.com' } as unknown as OnboardingDraft['billing'];

describe('packages belong to the company they were picked for', () => {
  it('the key is the company plus the picked client', () => {
    expect(companyKeyOf(company(7))).toBe('7:');
    expect(companyKeyOf(company(7, 'client-uuid'))).toBe('7:client-uuid');
    expect(companyKeyOf(undefined)).toBe(':');
  });

  it('picking packages records whose they are', () => {
    expect(withPackage({ company: company(7) }, pkg)).toEqual({
      company: company(7),
      package: pkg,
      packageCompanyKey: '7:',
    });
  });

  it('same company: kept', () => {
    const draft = { company: company(7), package: pkg, billing, packageCompanyKey: '7:' };

    expect(dropStalePackage(draft)).toEqual({ draft, cleared: false });
  });

  it('another company: package and billing cleared', () => {
    const draft = { company: company(9), package: pkg, billing, packageCompanyKey: '7:' };

    expect(dropStalePackage(draft)).toEqual({ draft: { company: company(9) }, cleared: true });
  });

  it('same company, another client: cleared too', () => {
    const draft = { company: company(7, 'client-b'), package: pkg, packageCompanyKey: '7:client-a' };

    expect(dropStalePackage(draft).cleared).toBe(true);
  });

  it('a resumed draft with no record of whose they are: kept, and adopted', () => {
    const draft = { company: company(7), package: pkg };

    expect(dropStalePackage(draft)).toEqual({
      draft: { company: company(7), package: pkg, packageCompanyKey: '7:' },
      cleared: false,
    });
  });

  it('nothing picked yet: nothing to do', () => {
    const draft = { company: company(9) };

    expect(dropStalePackage(draft)).toEqual({ draft, cleared: false });
  });
});
