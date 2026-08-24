import type { ProductId } from '@/types/domain';

/**
 * Accumulated wizard state. Each step contributes its section and the parent
 * page owns the full draft in local state. Kept out of Redux because it's
 * a single-page transient (per constitution: form state does not enter Redux).
 * Persistence for resumable onboarding (BRD-001) is a Phase 2 backend concern.
 */

export type IndustryOption =
  | 'Technology'
  | 'Healthcare'
  | 'Financial Services'
  | 'Retail'
  | 'Manufacturing'
  | 'Services'
  | 'Other';

export type CompanySizeOption =
  | '1-50'
  | '51-200'
  | '201-500'
  | '501-2000'
  | '2000+';

export interface CompanySection {
  name: string;
  registrationNumber?: string;
  contactName: string;
  jobTitle?: string;
  contactEmail: string;
  contactPhone?: string;
  address: string;
  industry: IndustryOption;
  companySize: CompanySizeOption;
}

export interface ProductsSection {
  productIds: ProductId[];
}

export interface PlanSection {
  planId: string;
  notes?: string;
}

export type BillingCycleOption = 'monthly' | 'annual';

export interface BillingSection {
  cycle: BillingCycleOption;
  billingEmail: string;
  firstBillingDate: string;
  notes?: string;
}

export type PaymentMethod = 'stripe_link' | 'test_paid';

export interface PaymentSection {
  method: PaymentMethod;
}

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

export interface UserInvite {
  id: string;
  fullName: string;
  email: string;
  isPrimary: boolean;
}

export interface OnboardingDraft {
  company?: CompanySection;
  products?: ProductsSection;
  plan?: PlanSection;
  billing?: BillingSection;
  payment?: PaymentSection;
  productForm?: ProductFormSection;
  users?: UserInvite[];
}

/** The eight explicit steps, ordered. */
export const WIZARD_STEPS = [
  { key: 'company', label: 'Company' },
  { key: 'products', label: 'Products' },
  { key: 'plan', label: 'Plan' },
  { key: 'billing', label: 'Billing' },
  { key: 'payment', label: 'Payment' },
  { key: 'productForm', label: 'Forms' },
  { key: 'users', label: 'Users' },
  { key: 'review', label: 'Activate' },
] as const;

export type WizardStepKey = (typeof WIZARD_STEPS)[number]['key'];
