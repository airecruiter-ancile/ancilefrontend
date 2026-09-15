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
  /** The client's own email — distinct from the primary contact's `contactEmail` below. */
  clientEmail?: string;
  /**
   * Whether the primary contact below was typed fresh or picked from the
   * selected company's existing people (CompanyStep.tsx's "Existing user"
   * tab) — `existingUserId` is client-side bookkeeping only (drives which
   * fields render read-only and gets cleared on company change); it's never
   * sent to the backend. The backend's own find-or-create-by-email upsert
   * is what actually reuses the person, keyed on `contactEmail` matching
   * theirs exactly.
   */
  primaryUserMode: 'new' | 'existing';
  existingUserId?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
}

/**
 * Package selection replaces the old separate "select products, then find a
 * matching package" flow — an admin now picks a package directly (each one
 * bundles a fixed set of products, shown alongside its own pricing), so
 * backendProductIds is derived from the chosen package's own product bundle
 * rather than captured as an independent step.
 */
export interface PackageSection {
  planId: string;
  planType: 'weekly' | 'monthly' | 'annual';
  /** The package's own charge_cycle (WEEKLY/MONTHLY only) — display-only on
   * the Billing step; the pricing/subscription logic uses `planType` (the
   * cycle actually picked from the package's pricing tiers), not this. */
  chargeCycle: 'weekly' | 'monthly';
  backendProductIds: string[];
  notes?: string;
}

export interface BillingSection {
  billingEmail: string;
  notes?: string;
}

export type PaymentMethod = 'card' | 'ach' | 'stripe_link' | 'invoice' | 'test_paid';

/**
 * Card/ACH carry the full confirmed-payment data through to Step 5's commit
 * (2026-09-07) — unlike the Payment-Link/Manual-Invoice carve-out, which
 * commits its own record immediately at Payment time and has nothing left
 * to carry forward. Previously this collapsed to just `{method}`, which
 * worked when Payment itself called the backend directly; the deferred
 * Card/ACH path needs these fields to survive all the way to `commitOnboarding`.
 */
export interface PaymentSection {
  method: PaymentMethod;
  stripeCustomerId?: string;
  paymentMethodId?: string;
  accountHolderName?: string;
  routingNumber?: string;
  accountNumber?: string;
  accountType?: 'checking' | 'savings';
}

/** Discriminated union passed to PaymentStep.onSubmit */
export type PaymentSubmitValues =
  | { method: 'card'; stripeCustomerId: string; paymentMethodId: string }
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
  /** The actual dynamic-form-builder answers captured on the Forms step —
   * distinct from `productForm` above (a legacy hardcoded-fields shape).
   * Only ever populated by an explicit "Save Draft" click on Forms for the
   * deferred Card/ACH path, so a resumed draft doesn't lose just-entered
   * answers; the Step 5 commit payload is built fresh from the form itself
   * on a normal (non-resumed) Submit. */
  formResponses?: { productId: string; responses: Record<string, unknown> }[];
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
