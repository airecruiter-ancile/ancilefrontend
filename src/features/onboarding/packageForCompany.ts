import type { OnboardingDraft } from './types';

/**
 * Packages (and Billing, which follows them) belong to the company / client
 * they were picked for. Going back to Company and switching to another one
 * must not carry the old Main / Add-on picks forward (2026-12-20, UAT).
 */
export function companyKeyOf(company: OnboardingDraft['company']): string {
  return `${company?.companyId ?? ''}:${company?.existingClientId ?? ''}`;
}

/** The draft with these packages, recorded as the current company's. */
export function withPackage(draft: OnboardingDraft, pkg: OnboardingDraft['package']): OnboardingDraft {
  return { ...draft, package: pkg, packageCompanyKey: companyKeyOf(draft.company) };
}

/**
 * Drops Package and Billing when they were picked for another company /
 * client. A draft with no record of whose they are (resumed from before
 * this existed) keeps them and adopts the current company.
 */
export function dropStalePackage(draft: OnboardingDraft): { draft: OnboardingDraft; cleared: boolean } {
  if (!draft.package && !draft.billing) {
    return { draft, cleared: false };
  }
  const key = companyKeyOf(draft.company);
  if (draft.packageCompanyKey === undefined) {
    return { draft: { ...draft, packageCompanyKey: key }, cleared: false };
  }
  if (draft.packageCompanyKey === key) {
    return { draft, cleared: false };
  }
  const rest = { ...draft };
  delete rest.package;
  delete rest.billing;
  delete rest.packageCompanyKey;
  return { draft: rest, cleared: true };
}
