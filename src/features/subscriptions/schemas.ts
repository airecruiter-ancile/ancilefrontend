import { z } from 'zod';

import { CANCEL_REASONS } from '@/types/domain';

/**
 * Zod schemas for the subscription-actions dialogs.
 * BRD-002: pause and cancel both require a reason. Cancel additionally
 * requires a structured reason code from the enum.
 */

export const pauseSubscriptionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(6, 'Please give at least a short reason for the pause.')
    .max(500, 'Keep the reason under 500 characters.'),
  // Prorated client credit for unused time in the current billing period —
  // optional (0/blank means "pause with no credit"); the real cap against
  // the invoice total is enforced server-side, this is just UX assistance.
  refundAmount: z.coerce.number().min(0, 'Amount cannot be negative.').optional(),
});
export type PauseSubscriptionInput = z.infer<typeof pauseSubscriptionSchema>;

export const cancelSubscriptionSchema = z.object({
  // Optional per explicit request (2026-09-29) — the Reason field in the
  // Cancel dialog is collapsed/opt-in, not a required field. Note this
  // departs from BRD-002's "pause and cancel both require a reason" as
  // originally documented above.
  reason: z.enum(CANCEL_REASONS).optional(),
  notes: z
    .string()
    .trim()
    .max(500, 'Keep notes under 500 characters.')
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type CancelSubscriptionInput = z.infer<typeof cancelSubscriptionSchema>;

export const changeNextBillingDateSchema = z.object({
  nextBillingDate: z
    .string()
    .min(1, 'Select a date.')
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date.')
    .refine((v) => Date.parse(v) > Date.now(), 'The new billing date must be in the future.'),
});
export type ChangeNextBillingDateInput = z.infer<typeof changeNextBillingDateSchema>;
