import { formatDate } from '@/lib/format';
import type { WebhookEvent } from '@/types/domain';

/** `ANCILE-INV-000412` → `INV-000412`; null when the API sent no number. */
export function shortInvoiceNumber(invoiceNumber: string | undefined): string | null {
  return invoiceNumber ? invoiceNumber.replace(/^ANCILE-/, '') : null;
}

/** `Dec 18` this year, `Mar 5, 2019` otherwise. */
export function shortDay(value: string): string {
  const date = new Date(value);
  return formatDate(value, date.getFullYear() === new Date().getFullYear() ? 'MMM d' : 'MMM d, yyyy');
}

/** A billing period on one line: `Nov 18 – Dec 18`. */
export function formatPeriod(start: string, end: string): string {
  return `${shortDay(start)} – ${shortDay(end)}`;
}

/** A Stripe event type in words: `invoice.payment_failed` → `Invoice payment failed`. */
export function humanizeWebhookType(type: string): string {
  const words = type.replace(/^customer\.(?=subscription)/, '').replace(/[._]/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** How many of the recent deliveries got through on the first attempt. */
export function firstAttemptSummary(
  events: Pick<WebhookEvent, 'status' | 'attemptCount'>[],
): { firstAttempt: number; total: number } {
  return {
    firstAttempt: events.filter((e) => e.status === 'delivered' && e.attemptCount <= 1).length,
    total: events.length,
  };
}
