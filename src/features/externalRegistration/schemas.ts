import { z } from 'zod';

import { ADDRESS_MAX_LENGTH, addressMaxLengthMessage, optionalPhoneSchema } from '@/lib/validation';

/**
 * A trimmed-down subset of `onboarding/schemas.ts`'s companySchema — the
 * approved external design has no Industry/Company size fields (optional
 * server-side on CreateCustomerDto, so simply omitting them is safe), and
 * only Company/Organisation, Primary Contact Name, and Business Email are
 * marked required in the design.
 */
export const externalCompanySchema = z.object({
  name: z.string().trim().min(2, 'Company name is required.'),
  registrationNumber: z.string().trim().optional().transform((v) => v || undefined),
  contactName: z.string().trim().min(2, 'Contact name is required.'),
  jobTitle: z.string().trim().optional().transform((v) => v || undefined),
  contactEmail: z.string().trim().email('A valid email is required.'),
  contactPhone: optionalPhoneSchema,
  address: z.string().trim().max(ADDRESS_MAX_LENGTH, addressMaxLengthMessage).optional().transform((v) => v || undefined),
});
export type ExternalCompanyFormInput = z.infer<typeof externalCompanySchema>;

// Mirrors the internal onboarding wizard's productsSchema exactly
// (onboarding/schemas.ts) — external registration now allows selecting more
// than one product, same as the internal wizard.
export const externalProductsSchema = z.object({
  productIds: z.array(z.string()).min(1, 'Select at least one product.'),
  backendProductIds: z.array(z.string()),
});
export type ExternalProductsFormInput = z.infer<typeof externalProductsSchema>;

export const EXTERNAL_BILLING_CYCLES = ['weekly', 'monthly', 'annual'] as const;
export type ExternalBillingCycle = (typeof EXTERNAL_BILLING_CYCLES)[number];

// planId stores a composite key: `${packageId}:${'weekly'|'monthly'|'annual'}`,
// same convention as the internal onboarding wizard's planSchema.
export const externalPackageSchema = z.object({
  planId: z.string().min(1, 'Select a package and billing cycle.'),
});
export type ExternalPackageFormInput = z.infer<typeof externalPackageSchema>;

export const externalBillingSchema = z.object({
  billingEmail: z.string().trim().email('A valid billing email is required.'),
});
export type ExternalBillingFormInput = z.infer<typeof externalBillingSchema>;

/** Maps the frontend's lowercase cycle key to backend's UpdatePlanDto enum. */
export const BillingCycleToBackend: Record<ExternalBillingCycle, 'WEEKLY' | 'MONTHLY' | 'ANNUAL'> = {
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  annual: 'ANNUAL',
};

// Mirrors the internal onboarding wizard's inviteSchema exactly
// (onboarding/schemas.ts).
export const externalInviteSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.'),
  email: z.string().trim().email('A valid email is required.'),
});
export type ExternalInviteFormInput = z.infer<typeof externalInviteSchema>;
