/**
 * Accumulated wizard state. Each step contributes its section and the parent
 * page owns the full draft in local state. Kept out of Redux because it's
 * a single-page transient (per constitution: form state does not enter Redux).
 * Persistence for resumable onboarding (BRD-001) is a Phase 2 backend concern.
 */

/**
 * `companyMode` decides whether `name` was typed fresh ("new") or copied
 * from a picked `companyId`'s own companyName ("existing") — see
 * `CompanyStep.tsx`. Either way `name` always carries the resolved company
 * name, so every downstream consumer (Customer.name, duplicate-name check,
 * customerCode generation) stays unaware of which mode produced it.
 */
export interface CompanySection {
  companyMode: 'existing' | 'new';
  companyId?: number;
  name: string;
  clientName?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
}

/**
 * Package selection replaces the old separate "select products, then find a
 * matching package" flow — an admin now picks a package directly (each one
 * bundles a fixed set of products, shown alongside its own pricing), so
 * productIds/backendProductIds are derived from the chosen package's own
 * product bundle rather than captured as an independent step.
 */
export interface PackageSection {
  planId: string;
  planType: 'weekly' | 'monthly' | 'annual';
  productIds: string[];
  backendProductIds: string[];
  notes?: string;
}

export interface BillingSection {
  billingEmail: string;
  firstBillingDate: string;
  notes?: string;
}

export type PaymentMethod = 'card' | 'ach' | 'stripe_link' | 'invoice' | 'test_paid';

export interface PaymentSection {
  method: PaymentMethod;
}

/** Discriminated union passed to PaymentStep.onSubmit */
export type PaymentSubmitValues =
  | { method: 'card'; paymentMethodId?: string }
  | { method: 'ach'; accountHolderName: string; routingNumber: string; accountNumber: string; accountType: 'checking' | 'savings' }
  | { method: 'stripe_link' }
  | { method: 'invoice'; terms: string; poNumber?: string };

/**
 * Phase 1: hardcoded set for AI Recruitment (until form-builder ships).
 * Keys align with the V2 prototype fields.
 */
export interface ProductFormSection {
  monthlyVolume: string;
  operatingRegions: string;
  currentAts?: string;
  useCase: string;
  hiringTeamSize?: string;
  goLiveDate?: string;
}

export interface SavedPaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
}

export interface UserInvite {
  id: string;
  fullName: string;
  email: string;
  isPrimary: boolean;
}

export interface OnboardingDraft {
  company?: CompanySection;
  package?: PackageSection;
  billing?: BillingSection;
  payment?: PaymentSection;
  productForm?: ProductFormSection;
  users?: UserInvite[];
}

/**
 * The five explicit steps, ordered. Users + Activate are no longer separate
 * steps — the primary contact captured in Company is already seeded into
 * `draft.users`, so submitting Forms activates the customer immediately
 * (see OnboardingWizardPage's 'productForm' case). Additional users are
 * added afterwards from the client's detail page, not during onboarding.
 */
export const WIZARD_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'package', label: 'Package' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'productForm', label: 'Forms' },
] as const;

export type WizardStepKey = (typeof WIZARD_STEPS)[number]['key'];
