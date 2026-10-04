import { z } from 'zod';

import { optionalPhoneSchema } from '@/lib/validation';

/**
 * Per-step Zod schemas. Each step's form uses its own resolver so the user
 * only sees validation errors for the section they're on.
 */

export const companySchema = z
  .object({
    companyMode: z.enum(['existing', 'new']),
    companyId: z.number().int().positive().optional(),
    /** Set only via the "Use an existing client" picker (Existing Company
     * mode) — a Client can hold any number of Subscriptions, so this opens a
     * new one against an already-real Client instead of creating another.
     * Client Name/Client Email Address are moot in that case (inherited
     * from the picked Client, never submitted) — see CompanyStep.tsx. */
    existingClientId: z.string().optional(),
    name: z.string().trim().min(2, 'Company name is required.'),
    clientName: z.string().trim().min(2, "AO's name is required."),
    clientEmail: z.string().trim().email("A valid AO's email is required."),
    // Always a name+email pair, whether the person turns out to be brand
    // new or an existing person the backend's find-or-create-by-email
    // upsert reuses — CompanyStep.tsx live-checks the typed email (no
    // picker/mode field needed) and surfaces the result inline.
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

// Each selection's `key` stores a composite: `${packageId}:${'weekly'|'monthly'|'annual'}`
// — productIds/backendProductIds aren't independently validated form fields;
// they're derived from the selected package's own product bundle at submit
// time (see PackageStep.tsx). Package Composition Rules: at most one entry
// may be `isMain: true` (the Main Packages section is a single radio pick),
// any number may come from Add-on Packages — mirrors the backend's
// `assertAtMostOneMainSubscription` guard. Each package keeps its own
// independent billing cycle (2026-09-28) — no shared-cycle requirement.
export const packageSelectionEntrySchema = z.object({
  key: z.string().min(1),
  isMain: z.boolean(),
});
export const packageSchema = z
  .object({
    selections: z.array(packageSelectionEntrySchema).min(1, 'Select at least one package.'),
    notes: z.string().trim().optional().transform((v) => v || undefined),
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
