import type { ExternalBillingCycle, ExternalBillingFormInput, ExternalCompanyFormInput } from './schemas';

/** One or more products — mirrors the internal onboarding wizard's
 * ProductsSection exactly (`onboarding/types.ts`). Display names aren't
 * stored here; look them up via useGetExternalProductsQuery() by backendId,
 * same as the internal wizard's steps do. */
export interface ProductsSelection {
  productIds: string[];
  backendProductIds: string[];
}

export interface PackageSelection {
  packageId: string;
  packageName: string;
  billingCycle: ExternalBillingCycle;
  price: number;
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
  products?: ProductsSelection;
  package?: PackageSelection;
  billing?: ExternalBillingFormInput;
  users?: UserInvite[];
}

// 2026-09-15 — collapsed from 7 steps to these exact 5, matching the
// internal onboarding wizard's own WIZARD_STEPS one-for-one (same keys,
// same labels): 'product'/'package' now share one 'package' step (see
// ExternalRegistrationPage.tsx's packagePhase sub-state), and 'users' is
// now the second sub-phase of 'forms' instead of its own top-level step —
// same pattern, so the outer stepper always shows exactly 5 circles.
export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'package', label: 'Package' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'forms', label: 'Forms' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
