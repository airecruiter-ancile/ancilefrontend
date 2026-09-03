import { z } from 'zod';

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
  contactPhone: z.string().trim().optional().transform((v) => v || undefined),
  address: z.string().trim().optional().transform((v) => v || undefined),
});
export type ExternalCompanyFormInput = z.infer<typeof externalCompanySchema>;

export const EXTERNAL_BILLING_CYCLES = ['weekly', 'monthly', 'annual'] as const;
export type ExternalBillingCycle = (typeof EXTERNAL_BILLING_CYCLES)[number];

export const externalBillingSchema = z.object({
  billingCycle: z.enum(EXTERNAL_BILLING_CYCLES),
  billingEmail: z.string().trim().email('A valid billing email is required.'),
});
export type ExternalBillingFormInput = z.infer<typeof externalBillingSchema>;

/** Maps the frontend's lowercase cycle key to backend's UpdatePlanDto enum. */
export const BillingCycleToBackend: Record<ExternalBillingCycle, 'WEEKLY' | 'MONTHLY' | 'ANNUAL'> = {
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  annual: 'ANNUAL',
};
