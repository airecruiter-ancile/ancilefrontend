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

export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company Details', title: 'Client Registration' },
  { key: 'product', label: 'Select Product', title: 'Select Product' },
  { key: 'package', label: 'Select Package', title: 'Select Package' },
  { key: 'billing', label: 'Billing Details', title: 'Billing Details' },
  { key: 'payment', label: 'Payment', title: 'Stripe Payment' },
  { key: 'forms', label: 'Onboarding Form', title: 'Product Information' },
  { key: 'users', label: 'Add User', title: 'Add Primary User' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
