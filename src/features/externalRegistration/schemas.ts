import { z } from 'zod';

import { requiredMaskedPhoneSchema } from '@/lib/validation';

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
    // Cosmetic-only, never validated/submitted — purely so CompanyDetailsStep
    // can restore the visible Company input's text after a draft reload in
    // 'existing' mode, where `name` itself is deliberately left undefined
    // (the backend only ever needs `companyId` there). Without this, the box
    // falls back to blank on reload even though the match itself (companyId)
    // is still correctly remembered — nothing was actually lost, but it reads
    // as if it was. See CompanyDetailsStep.tsx's own company-match effect.
    companyDisplayName: z.string().optional(),
    // 2026-09-24 — Client/Client Email required frontend-only, at the
    // user's explicit request ("no backend required now"): the backend DTO
    // still accepts both as optional, unchanged — this is purely a UI-side
    // validation tightening on the external self-registration form.
    clientName: z.string().trim().min(2, 'Client name is required.'),
    clientEmail: z.string().trim().email('A valid client email is required.'),
    contactName: z.string().trim().min(2, 'Contact name is required.'),
    contactEmail: z.string().trim().email('A valid email is required.'),
    // 2026-10-15 — required at the user's explicit request: the Continue
    // button must stay disabled until a phone number is entered, same as
    // the internal wizard's own Company step. Uses the masked-input-
    // specific schema (2026-10-29 fix) since this field renders via
    // PhoneInput — see requiredMaskedPhoneSchema's own doc comment.
    contactPhone: requiredMaskedPhoneSchema,
  })
  .refine((v) => v.companyMode !== 'existing' || v.companyId !== undefined, {
    message: 'Search for and select a company.',
    path: ['companyId'],
  })
  .refine((v) => v.companyMode !== 'new' || (v.name !== undefined && v.name.trim().length >= 2), {
    message: 'Company name is required.',
    path: ['name'],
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

// Each selection's `key` stores a composite: `${packageId}:${'weekly'|'monthly'|'annual'}`,
// same convention as the internal onboarding wizard's packageSchema. Package
// Composition Rules (2026-09-29, feature parity with internal): at most one
// entry may be `isMain: true` (the Main Packages section is a single radio
// pick), any number may come from Add-on Packages. No shared-cycle
// requirement across selections.
export const externalPackageSelectionEntrySchema = z.object({
  key: z.string().min(1),
  isMain: z.boolean(),
});
export const externalPackageSchema = z
  .object({
    selections: z.array(externalPackageSelectionEntrySchema).min(1, 'Select at least one package.'),
  })
  .superRefine((v, ctx) => {
    const mainCount = v.selections.filter((s) => s.isMain).length;
    if (mainCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one package may be the Main package.',
        path: ['selections'],
      });
    }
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
