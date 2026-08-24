import { z } from 'zod';

import { REFUND_REASONS } from '@/types/domain';

/**
 * Refund a paid invoice — Stripe supports partial refunds so amount is a
 * positive number bounded at the invoice total, enforced in the mutation.
 * BRD-003 says all lifecycle events audit-log; reason is mandatory to satisfy
 * that.
 */
export const refundInvoiceSchema = z.object({
  amount: z
    .coerce.number()
    .positive('Refund amount must be greater than zero.')
    .max(1_000_000, 'Amount out of range.'),
  reason: z.enum(REFUND_REASONS, {
    errorMap: () => ({ message: 'Select a refund reason.' }),
  }),
  notes: z
    .string()
    .trim()
    .max(500, 'Keep notes under 500 characters.')
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type RefundInvoiceInput = z.infer<typeof refundInvoiceSchema>;
