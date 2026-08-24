import { z } from 'zod';

/**
 * Per-step Zod schemas. Each step's form uses its own resolver so the user
 * only sees validation errors for the section they're on.
 */

const INDUSTRIES = [
  'Technology',
  'Healthcare',
  'Financial Services',
  'Retail',
  'Manufacturing',
  'Services',
  'Other',
] as const;

const COMPANY_SIZES = ['1-50', '51-200', '201-500', '501-2000', '2000+'] as const;

export const companySchema = z.object({
  name: z.string().trim().min(2, 'Company name is required.'),
  registrationNumber: z.string().trim().optional().transform((v) => v || undefined),
  contactName: z.string().trim().min(2, 'Contact name is required.'),
  jobTitle: z.string().trim().optional().transform((v) => v || undefined),
  contactEmail: z.string().trim().email('A valid email is required.'),
  contactPhone: z.string().trim().optional().transform((v) => v || undefined),
  address: z.string().trim().min(6, 'Address is required.'),
  industry: z.enum(INDUSTRIES),
  companySize: z.enum(COMPANY_SIZES),
});
export type CompanyFormInput = z.infer<typeof companySchema>;

export const productsSchema = z.object({
  productIds: z
    .array(
      z.enum(['manual-recruitment', 'ai-recruitment', 'video-interview']),
    )
    .min(1, 'Select at least one product.'),
});
export type ProductsFormInput = z.infer<typeof productsSchema>;

export const planSchema = z.object({
  planId: z.string().min(1, 'Select a plan.'),
  notes: z.string().trim().optional().transform((v) => v || undefined),
});
export type PlanFormInput = z.infer<typeof planSchema>;

export const billingSchema = z.object({
  cycle: z.enum(['monthly', 'annual']),
  billingEmail: z.string().trim().email('A valid billing email is required.'),
  firstBillingDate: z
    .string()
    .min(1, 'Choose a first billing date.')
    .refine(
      (v) => !Number.isNaN(new Date(v).getTime()),
      'Choose a valid date.',
    ),
  notes: z.string().trim().optional().transform((v) => v || undefined),
});
export type BillingFormInput = z.infer<typeof billingSchema>;

export const paymentSchema = z.object({
  method: z.enum(['stripe_link', 'test_paid']),
});
export type PaymentFormInput = z.infer<typeof paymentSchema>;

/**
 * Hardcoded for AI Recruitment (Phase 1). When form-builder ships, the
 * shape becomes dynamic — this schema becomes a fallback for products
 * without a published form definition.
 */
export const productFormSchema = z.object({
  monthlyVolume: z.string().trim().min(1, 'Enter expected volume.'),
  operatingRegions: z.string().trim().min(2, 'Enter operating regions.'),
  currentAts: z.string().trim().optional().transform((v) => v || undefined),
  useCase: z.string().trim().min(6, 'Describe the primary use case.'),
  hiringTeamSize: z.string().trim().optional().transform((v) => v || undefined),
  goLiveDate: z.string().optional().transform((v) => v || undefined),
});
export type ProductFormFormInput = z.infer<typeof productFormSchema>;

export const inviteSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the user’s full name.'),
  email: z.string().trim().email('A valid email is required.'),
});
export type InviteFormInput = z.infer<typeof inviteSchema>;
