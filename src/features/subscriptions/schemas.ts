import { z } from 'zod';

import { CANCEL_REASONS } from '@/types/domain';

/**
 * Zod schemas for the subscription-actions dialogs.
 * BRD-002 originally required a reason for both pause and cancel. Cancel's
 * reason became optional on 2026-09-29 (see note below). Pause's reason was
 * optional from 2026-10-27 and is required again from 2026-11-02 (explicit
 * user request) — the backend enforces the same rule.
 */

export const pauseSubscriptionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Enter a reason for pausing this subscription.')
    .max(500, 'Keep the reason under 500 characters.'),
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
