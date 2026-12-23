import type { PaymentLinkListItem, PaymentLinkStatus } from '@/features/billing/paymentLinkApi';
import type { Invoice, InvoiceStatus } from '@/types/domain';

/**
 * A client's billing activity — its invoices and payment links in one list
 * (client page → Billing). A paid link shows once, as its invoice ("Linked
 * payment link · PL-n"): the BM invoice when one is recorded for it, else
 * the invoice Stripe issued (a one-time link has no BM invoice). Links not
 * paid (active, settling, expired) show as themselves.
 */
export type ActivityType = 'all' | 'invoices' | 'links';

/** One status for every record: an invoice's, or a link's in invoice words. */
export type ActivityStatus = InvoiceStatus | 'expired';

/** The status dropdown: a status, or the newest paid / failed record. */
export type ActivityStatusFilter = ActivityStatus | 'all' | 'last_paid' | 'last_failed';

export type ActivityRow =
  | { kind: 'invoice'; key: string; date: string; invoice: Invoice; link: PaymentLinkListItem | null }
  | { kind: 'stripe_invoice'; key: string; date: string; link: PaymentLinkListItem }
  | { kind: 'link'; key: string; date: string; link: PaymentLinkListItem };

const LINK_ACTIVITY_STATUS: Record<PaymentLinkStatus, ActivityStatus> = {
  OPEN: 'open',
  PROCESSING: 'pending_ach',
  PAID: 'paid',
  EXPIRED: 'expired',
};

export function activityStatusOf(row: ActivityRow): ActivityStatus {
  if (row.kind === 'invoice') return row.invoice.status;
  if (row.kind === 'stripe_invoice') return row.link.refund ? 'refunded' : 'paid';
  return LINK_ACTIVITY_STATUS[row.link.status];
}

/** `PL-0012` */
export function paymentLinkNumber(link: Pick<PaymentLinkListItem, 'paymentLinkId'>): string {
  return `PL-${String(link.paymentLinkId).padStart(4, '0')}`;
}

/** Whether a link matches the search (its number, what it's for, its invoice, coupon) and dates (made on). */
export function linkMatches(
  link: PaymentLinkListItem,
  filters: { search: string; dateFrom: string; dateTo: string },
): boolean {
  const q = filters.search.trim().toLowerCase();
  if (q) {
    const haystack = [
      paymentLinkNumber(link),
      link.description,
      link.invoice?.number ?? '',
      link.invoice?.paymentsInvoiceNumber ?? '',
      link.couponId ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  // Compared as the local calendar day it was made, like the invoice Dates filter.
  const made = new Date(link.createdAt);
  if (filters.dateFrom && made < new Date(`${filters.dateFrom}T00:00:00`)) return false;
  if (filters.dateTo && made > new Date(`${filters.dateTo}T23:59:59.999`)) return false;
  return true;
}

const newestFirst = (a: ActivityRow, b: ActivityRow) =>
  b.date.localeCompare(a.date) || a.key.localeCompare(b.key);

/** The three views' rows, newest first. */
export function buildActivity(
  invoices: Invoice[],
  links: PaymentLinkListItem[],
): Record<ActivityType, ActivityRow[]> {
  const linkOfInvoice = new Map(
    links.flatMap((link) =>
      link.invoice?.paymentsInvoiceId ? [[link.invoice.paymentsInvoiceId, link] as const] : [],
    ),
  );
  const invoiceRows: ActivityRow[] = invoices.map((invoice) => ({
    kind: 'invoice',
    key: `invoice:${invoice.id}`,
    date: invoice.issuedAt,
    invoice,
    link: linkOfInvoice.get(invoice.id) ?? null,
  }));
  const shownInvoiceIds = new Set(invoices.map((invoice) => invoice.id));
  // A paid link's Stripe invoice that BM has no invoice for (a one-time link).
  const stripeRows: ActivityRow[] = links
    .filter((link) => link.invoice?.sent && link.invoice.paymentsInvoiceId === null)
    .map((link) => ({
      kind: 'stripe_invoice',
      key: `stripe:${link.id}`,
      date: link.paidAt ?? link.createdAt,
      link,
    }));
  const linkRows: ActivityRow[] = links.map((link) => ({
    kind: 'link',
    key: `link:${link.id}`,
    date: link.createdAt,
    link,
  }));
  // In All, a paid link is its invoice — unless that invoice isn't in this list (filtered out).
  const shownAsInvoice = (link: PaymentLinkListItem) =>
    link.invoice?.sent === true &&
    (link.invoice.paymentsInvoiceId === null || shownInvoiceIds.has(link.invoice.paymentsInvoiceId));
  return {
    all: [
      ...invoiceRows,
      ...stripeRows,
      ...linkRows.filter((row) => row.kind === 'link' && !shownAsInvoice(row.link)),
    ].sort(newestFirst),
    invoices: [...invoiceRows, ...stripeRows].sort(newestFirst),
    links: linkRows.sort(newestFirst),
  };
}

/** The rows a status filter keeps (already newest first). */
export function filterByStatus(rows: ActivityRow[], status: ActivityStatusFilter): ActivityRow[] {
  if (status === 'all') return rows;
  if (status === 'last_paid' || status === 'last_failed') {
    const wanted: ActivityStatus = status === 'last_paid' ? 'paid' : 'failed';
    return rows.filter((row) => activityStatusOf(row) === wanted).slice(0, 1);
  }
  return rows.filter((row) => activityStatusOf(row) === status);
}
