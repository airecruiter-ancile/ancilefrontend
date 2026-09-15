import { z } from 'zod';

import { optionalEmailSchema, optionalPhoneSchema } from '@/lib/validation';

/**
 * A trimmed-down subset of `onboarding/schemas.ts`'s companySchema, but the
 * shape now matches internal exactly, field-for-field (Company/Organisation,
 * Client, Client Email Address, User Name/Email/Phone) — the backend
 * controller for both accepts the exact same `CreateOnboardingRequestDto`,
 * so `clientName`/`clientEmail` were always valid here too, just missing
 * from this form. Registration Number, Job Title, and Company Address were
 * all dropped (2026-09-15) at the user's request — still accepted
 * (optional) server-side, just not collected here.
 *
 * 2026-09-15 — companyMode/companyId added, mirroring the internal wizard's
 * own shape: a self-registrant may now search for and attach to an existing
 * company (via CompanySearchInput) instead of always creating a new one.
 */
export const externalCompanySchema = z
  .object({
    companyMode: z.enum(['new', 'existing']),
    companyId: z.number().int().positive().optional(),
    name: z.string().trim().optional(),
    clientName: z.string().trim().optional().transform((v) => v || undefined),
    clientEmail: optionalEmailSchema,
    contactName: z.string().trim().min(2, 'Contact name is required.'),
    contactEmail: z.string().trim().email('A valid email is required.'),
    contactPhone: optionalPhoneSchema,
  })
  .refine((v) => v.companyMode !== 'existing' || v.companyId !== undefined, {
    message: 'Search for and select a company.',
    path: ['companyId'],
  })
  .refine((v) => v.companyMode !== 'new' || (v.name !== undefined && v.name.trim().length >= 2), {
    message: 'Company name is required.',
    path: ['name'],
  })
  // Mirrors internal companySchema's identical rule exactly — the client's
  // own contact email and the user's own login email are two different
  // people and shouldn't be allowed to collide.
  .superRefine((v, ctx) => {
    if (!v.clientEmail) return;
    if (v.clientEmail.trim().toLowerCase() !== v.contactEmail.trim().toLowerCase()) return;
    const message = 'Client email must be different from the user email.';
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['clientEmail'] });
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['contactEmail'] });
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

// 2026-09-15 — notes added, matching the internal wizard's own
// billingSchema exactly (onboarding/schemas.ts) — maps to the same
// UpdatePlanDto.planNotes field both flows already share.
export const externalBillingSchema = z.object({
  billingEmail: z.string().trim().email('A valid billing email is required.'),
  notes: z.string().trim().optional().transform((v) => v || undefined),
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
