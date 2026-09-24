import type { ExternalBillingCycle, ExternalBillingFormInput, ExternalCompanyFormInput } from './schemas';

/**
 * 2026-09-15 — a package is picked directly now (internal wizard's own
 * PackageStep.tsx pattern), not derived from a separate product-selection
 * step — `backendProductIds` comes from the *picked package's own* bundled
 * products, same as internal's `PackageSection.backendProductIds`. There's
 * no more standalone `ProductsSelection` in the draft at all.
 */
export interface PackageSelection {
  packageId: string;
  packageName: string;
  billingCycle: ExternalBillingCycle;
  price: number;
  backendProductIds: string[];
}

export interface ExternalDraft {
  company?: ExternalCompanyFormInput;
  package?: PackageSelection;
  billing?: ExternalBillingFormInput;
}

// 2026-09-15 — collapsed from 7 steps to these exact 5, originally matching
// the internal onboarding wizard's own WIZARD_STEPS one-for-one (same keys,
// same labels): 'package' now picks a package directly (no separate
// product-selection screen, same as internal's own PackageStep.tsx). The
// primary ClientUser row is created atomically with the customer server-side
// (see CustomerRepository.createWithPrimaryUser) — there is no separate
// "add users" step/phase in this flow at all.
//
// 2026-09-24 — the last step's LABEL (not its key) diverged from the
// internal wizard's "Forms" as part of the "Client Operations" rebrand of
// this external page only; the internal wizard's own step still reads
// "Forms". `key: 'forms'` is unchanged — it's used programmatically
// throughout ExternalRegistrationPage.tsx's `switch`/`goToStep` calls.
export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'package', label: 'Package' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'forms', label: 'Other Info' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
