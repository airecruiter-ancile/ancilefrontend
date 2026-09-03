import type { PackagePricing } from '@/types/domain';

import type { ExternalBillingFormInput, ExternalCompanyFormInput } from './schemas';

export interface ProductSelection {
  productId: string;
  backendProductId: string;
  productName: string;
  packageId: string;
  packageName: string;
  /** Captured at selection time so BillingDetailsStep can offer only the
   * billing cycles this package actually prices, without a second fetch. */
  pricing: PackagePricing[];
}

export interface ExternalDraft {
  company?: ExternalCompanyFormInput;
  product?: ProductSelection;
  billing?: ExternalBillingFormInput;
}

export const EXTERNAL_STEPS = [
  { key: 'company', label: 'Company Details', title: 'Client Registration' },
  { key: 'product', label: 'Select Product', title: 'Select Product' },
  { key: 'billing', label: 'Billing Details', title: 'Billing Details' },
  { key: 'payment', label: 'Payment', title: 'Stripe Payment' },
  { key: 'forms', label: 'Onboarding Form', title: 'Product Information' },
] as const;

export type ExternalStepKey = (typeof EXTERNAL_STEPS)[number]['key'];
