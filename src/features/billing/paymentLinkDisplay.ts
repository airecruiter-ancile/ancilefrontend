import type { BadgeProps } from '@/components/ui/badge';
import type { PaymentLinkListItem, PaymentLinkStatus } from '@/features/billing/paymentLinkApi';

export const PAYMENT_LINK_STATUS: Record<
  PaymentLinkStatus,
  { label: string; variant: NonNullable<BadgeProps['variant']>; hint: string }
> = {
  OPEN: { label: 'Active', variant: 'info', hint: 'Can still be paid.' },
  PROCESSING: {
    label: 'Processing',
    variant: 'warning',
    hint: 'Paid by bank (ACH) — Stripe is settling it (3-5 business days).',
  },
  PAID: { label: 'Paid', variant: 'success', hint: 'Paid — Stripe emailed the invoice.' },
  EXPIRED: { label: 'Expired', variant: 'muted', hint: 'Not paid before it expired.' },
};

const CYCLE_LABEL: Record<string, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  day: 'Daily',
  week: 'Weekly',
  month: 'Monthly',
  year: 'Yearly',
};

/** "Monthly package", "Custom amount · One-time", "Custom amount · Weekly". */
export function paymentLinkKindLabel(
  link: Pick<PaymentLinkListItem, 'kind' | 'priceType' | 'recurringInterval'>,
): string {
  if (link.kind === 'PACKAGE') {
    const cycle = link.priceType ? CYCLE_LABEL[link.priceType] : undefined;
    return cycle ? `${cycle} package` : 'Package';
  }
  const cycle = link.recurringInterval ? CYCLE_LABEL[link.recurringInterval] : undefined;
  return `Custom amount · ${cycle ?? 'One-time'}`;
}

/** Where a link's invoice stands, in words. */
export function paymentLinkInvoiceNote(link: Pick<PaymentLinkListItem, 'status' | 'invoice'>): string {
  if (link.invoice?.sent) return `Invoice sent${link.invoice.number ? ` · ${link.invoice.number}` : ''}`;
  if (link.status === 'PROCESSING') return 'Invoice sent once the bank payment clears';
  if (link.status === 'EXPIRED') return 'Expired unpaid · no invoice';
  if (link.status === 'PAID') return 'Paid · invoice not yet issued';
  return 'Invoice not yet issued';
}

export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  ACTIVE: 'Active',
  PAST_DUE: 'Payment failed',
  PAUSED: 'Paused',
  SUSPENDED: 'Suspended',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};
