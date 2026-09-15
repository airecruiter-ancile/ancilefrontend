import { z } from 'zod';

import { optionalEmailSchema, optionalPhoneSchema } from '@/lib/validation';

/**
 * Per-step Zod schemas. Each step's form uses its own resolver so the user
 * only sees validation errors for the section they're on.
 */

export const companySchema = z
  .object({
    companyMode: z.enum(['existing', 'new']),
    companyId: z.number().int().positive().optional(),
    name: z.string().trim().min(2, 'Company name is required.'),
    clientName: z.string().trim().optional().transform((v) => v || undefined),
    clientEmail: optionalEmailSchema,
    // 'new' (default) captures a brand-new person in the three contact
    // fields below; 'existing' instead picks a known person from the
    // selected company (CompanyStep.tsx's tabs) — those same three fields
    // still carry the values (read-only, filled from the pick), so the
    // backend's find-or-create-by-email upsert can reuse them unchanged.
    primaryUserMode: z.enum(['new', 'existing']),
    existingUserId: z.string().optional(),
    contactName: z.string().trim().min(2, 'Contact name is required.'),
    contactEmail: z.string().trim().email('A valid email is required.'),
    contactPhone: optionalPhoneSchema,
  })
  // `name` is always required regardless of mode (CompanyStep.tsx keeps it
  // in sync with the picked company in "existing" mode), but "existing"
  // mode hides the `name` input in favour of a dropdown — so its own
  // required-field error has to attach to `companyId` instead, or it would
  // point at a field the admin can't even see.
  .refine((v) => v.companyMode !== 'existing' || v.companyId !== undefined, {
    message: 'Select a company.',
    path: ['companyId'],
  })
  // A brand-new company can't already have existing people to pick from —
  // CompanyStep.tsx's "Existing user" tab is disabled in this case, this is
  // just the defense-in-depth backstop matching the refine right above.
  .refine((v) => v.companyMode !== 'new' || v.primaryUserMode === 'new', {
    message: 'A new company has no existing users yet.',
    path: ['primaryUserMode'],
  })
  // Mirrors the companyId refine above: "existing" primary-user mode hides
  // the free-text contact inputs in favour of a picker, so its own
  // required-pick error has to attach to existingUserId, the field the
  // admin can actually see.
  .refine((v) => v.primaryUserMode !== 'existing' || v.existingUserId !== undefined, {
    message: 'Select an existing user.',
    path: ['existingUserId'],
  })
  // Client Email Address (the client's own contact) vs. User Email (the
  // primary contact seeded as the client's first login) — two different
  // people, so they shouldn't be allowed to collide. Case/whitespace-
  // insensitive to match the backend's own .trim().toLowerCase() storage
  // convention (see IsNotEqualTo, ancilebackend/src/common/validators/) —
  // both sides enforce this the same way, 2026-09-08.
  //
  // superRefine + two addIssue calls, not a single `.refine`: react-hook-form
  // only shows an error under the exact field a zod issue's `path` names, and
  // this rule is about the *pair* — flagging just one field would leave the
  // other looking untouched/valid, which is exactly what confused the admin
  // into not knowing why Next stayed disabled. Both fields get the identical
  // message.
  .superRefine((v, ctx) => {
    if (!v.clientEmail) return;
    if (v.clientEmail.trim().toLowerCase() !== v.contactEmail.trim().toLowerCase()) return;
    const message = 'Client email must be different from the user email.';
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['clientEmail'] });
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['contactEmail'] });
  });
export type CompanyFormInput = z.infer<typeof companySchema>;

// planId stores a composite key: `${packageId}:${'weekly'|'monthly'|'annual'}` —
// productIds/backendProductIds aren't independently validated form fields;
// they're derived from the selected package's own product bundle at submit
// time (see PackageStep.tsx), which is why this schema only covers the
// actual user-facing inputs (which package+cycle, optional notes).
export const packageSchema = z.object({
  planId: z.string().min(1, 'Select a package and billing cycle.'),
  notes: z.string().trim().optional().transform((v) => v || undefined),
});
export type PackageFormInput = z.infer<typeof packageSchema>;

export const billingSchema = z.object({
  billingEmail: z.string().trim().email('A valid billing email is required.'),
  notes: z.string().trim().optional().transform((v) => v || undefined),
});
export type BillingFormInput = z.infer<typeof billingSchema>;

export const achSchema = z.object({
  accountHolderName: z.string().trim().min(2, 'Account holder name is required.'),
  routingNumber: z
    .string()
    .trim()
    .regex(/^\d{9}$/, 'Routing number must be exactly 9 digits.'),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{4,17}$/, 'Account number must be 4–17 digits.'),
  accountType: z.enum(['checking', 'savings']),
});
export type AchFormInput = z.infer<typeof achSchema>;

export const paymentSchema = z.object({
  method: z.enum(['stripe_link', 'test_paid', 'card']),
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
