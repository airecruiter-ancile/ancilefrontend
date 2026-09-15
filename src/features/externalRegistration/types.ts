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

/** Mirrors the internal onboarding wizard's UserInvite exactly
 * (`onboarding/types.ts`) — the one primary client user created during
 * registration, who receives the Funnel activation email invitation. */
export interface UserInvite {
  id: string;
  fullName: string;
  email: string;
  isPrimary: boolean;
}

export interface ExternalDraft {
  company?: ExternalCompanyFormInput;
  package?: PackageSelection;
  billing?: ExternalBillingFormInput;
  users?: UserInvite[];
}

// 2026-09-15 — collapsed from 7 steps to these exact 5, matching the
// internal onboarding wizard's own WIZARD_STEPS one-for-one (same keys,
// same labels): 'package' now picks a package directly (no separate
// product-selection screen, same as internal's own PackageStep.tsx), and
// 'users' is a second sub-phase of 'forms' instead of its own top-level
// step — same pattern, so the outer stepper always shows exactly 5 circles.
export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'package', label: 'Package' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'forms', label: 'Forms' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
