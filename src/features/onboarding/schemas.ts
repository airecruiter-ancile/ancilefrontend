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
    name: z.string().trim().min(2, 'Company name is required.'),
    clientName: z.string().trim().optional().transform((v) => v || undefined),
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
  firstBillingDate: z
    .string()
    .min(1, 'Choose a first billing date.')
    .refine(
      (v) => !Number.isNaN(new Date(v).getTime()),
      'Choose a valid date.',
    )
    .refine((v) => {
      // String comparison against a local-calendar YYYY-MM-DD, not a Date
      // object — `<input type="date">` values are timezone-free calendar
      // dates, and comparing via `new Date(...)` can shift across midnight
      // in negative-UTC-offset zones and wrongly reject "today".
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      return v >= todayStr;
    }, 'First billing date cannot be in the past.'),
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
