/**
 * Accumulated wizard state. Each step contributes its section and the parent
 * page owns the full draft in local state. Kept out of Redux because it's
 * a single-page transient (per constitution: form state does not enter Redux).
 * Persistence for resumable onboarding (BRD-001) is a Phase 2 backend concern.
 */

/**
 * `companyMode` is a fixed literal, not a real choice (2026-10-29, explicit
 * decision) — internal onboarding no longer offers a "New Company" mode;
 * every onboarding picks an already-real company (created separately via
 * the Companies page), so `companyId` is always set once this step is
 * valid. Kept as a field at all only because downstream consumers
 * (OnboardingWizardPage's submit translation, PaymentStep) still read it.
 * `name` still always carries the resolved company name either way, so
 * those consumers (Customer.name, customerCode generation) stay unaware
 * this ever had a second mode.
 */
export interface CompanySection {
  companyMode: 'existing';
  companyId?: number;
  /** Set only via the "Use an existing client" picker — a Client can hold
   * any number of Subscriptions, so this opens a new one against an
   * already-real Client (its UUID id) instead of creating another. */
  existingClientId?: string;
  name: string;
  clientName?: string;
  /** The client's own email — distinct from the primary contact's `contactEmail` below. */
  clientEmail?: string;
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
 *
 * One entry per selected package (2026-09-28) — Package Composition Rules:
 * 0-1 entry may set `isMain: true` (the Main Packages section is a true
 * radio, at most one pick), any number may come from the Add-on Packages
 * section. Each entry keeps its own independent `planType` (billing cycle) —
 * no shared-cycle requirement across selections.
 */
export interface PackageSelectionEntry {
  planId: string;
  planType: 'weekly' | 'monthly' | 'annual';
  backendProductIds: string[];
  isMain: boolean;
}

export interface PackageSection {
  selections: PackageSelectionEntry[];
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
  stripeInvoiceId?: string;
  accountHolderName?: string;
  routingNumber?: string;
  accountNumber?: string;
  accountType?: 'checking' | 'savings';
}

/** Discriminated union passed to PaymentStep.onSubmit */
export type PaymentSubmitValues =
  // paymentMethodId is genuinely absent (2026-10-14) for a $0 cycle-1 charge
  // (chargeRequired: false) — nothing was confirmed since nothing was charged.
  | { method: 'card'; stripeCustomerId: string; paymentMethodId?: string; stripeInvoiceId?: string }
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
  /** Whose `package` is — `companyKeyOf(company)` when it was picked; a
   * different company / client drops it (see packageForCompany.ts). */
  packageCompanyKey?: string;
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
