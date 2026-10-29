import { z } from 'zod';

import { displayNameSchema, requiredMaskedPhoneSchema } from '@/lib/validation';

/**
 * Per-step Zod schemas. Each step's form uses its own resolver so the user
 * only sees validation errors for the section they're on.
 */

export const companySchema = z
  .object({
    // Fixed literal, not a real enum (2026-10-29, explicit decision) —
    // internal onboarding no longer offers a "New Company" mode; every
    // onboarding picks an already-real company (created separately via the
    // Companies page). Kept as a field at all only because downstream
    // consumers (OnboardingWizardPage's submit translation, PaymentStep)
    // still read it — external registration's own schema is untouched and
    // still supports both 'existing' and 'new'.
    companyMode: z.literal('existing'),
    companyId: z.number().int().positive({ message: 'Select a company.' }),
    /** Set only via the "Use an existing client" picker — a Client can hold
     * any number of Subscriptions, so this opens a new one against an
     * already-real Client instead of creating another. Client Name/Client
     * Email Address are moot in that case (inherited from the picked
     * Client, never submitted) — see CompanyStep.tsx. */
    existingClientId: z.string().optional(),
    name: displayNameSchema('Company name is required.', 2),
    clientName: displayNameSchema("AO's name is required.", 2),
    clientEmail: z.string().trim().email("A valid AO's email is required."),
    // Always a name+email pair, whether the person turns out to be brand
    // new or an existing person the backend's find-or-create-by-email
    // upsert reuses — CompanyStep.tsx live-checks the typed email (no
    // picker/mode field needed) and surfaces the result inline.
    contactName: displayNameSchema('Contact name is required.', 2),
    contactEmail: z.string().trim().email('A valid email is required.'),
    // 2026-10-14 — required at the user's explicit request: the Next button
    // must stay disabled until a phone number is entered. Uses the masked-
    // input-specific schema (2026-10-29 fix) since this field renders via
    // PhoneInput, not a plain text field — see requiredMaskedPhoneSchema's
    // own doc comment for why the generic requiredPhoneSchema let an
    // incomplete number through here.
    contactPhone: requiredMaskedPhoneSchema,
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
  fullName: displayNameSchema('Enter the user’s full name.', 2),
  email: z.string().trim().email('A valid email is required.'),
});
export type InviteFormInput = z.infer<typeof inviteSchema>;
