import { describe, expect, it } from 'vitest';

import {
  activityStatusOf,
  buildActivity,
  filterByStatus,
  linkMatches,
  paymentLinkNumber,
} from '@/features/billing/billingActivity';
import type { PaymentLinkListItem } from '@/features/billing/paymentLinkApi';
import type { Invoice } from '@/types/domain';

const invoice = (id: string, issuedAt: string, status: Invoice['status'] = 'paid'): Invoice => ({
  id,
  number: `ANCILE-INV-${id}`,
  clientId: 'c1',
  clientName: 'Acme',
  planName: 'P&D Regular Package',
  amount: 208,
  currency: 'USD',
  periodStart: issuedAt,
  periodEnd: issuedAt,
  issuedAt,
  status,
});

const link = (over: Partial<PaymentLinkListItem>): PaymentLinkListItem => ({
  id: 'l1',
  paymentLinkId: 1,
  kind: 'PACKAGE',
  description: 'P&D Regular Package',
  priceType: 'MONTHLY',
  recurringInterval: null,
  currency: 'usd',
  amountDueCents: 20200,
  couponId: null,
  billingEmail: 'a@yopmail.com',
  status: 'OPEN',
  url: 'https://checkout.stripe.com/c/pay/cs_1',
  expiresAt: '2026-12-24T10:00:00.000Z',
  expiresInMinutes: 1440,
  paidAt: null,
  createdAt: '2026-12-23T10:00:00.000Z',
  createdBy: null,
  invoice: null,
  refund: null,
  subscription: null,
  stripeMode: 'test',
  ...over,
});

const sentInvoice = (paymentsInvoiceId: string | null) => ({
  stripeInvoiceId: 'in_1',
  number: 'YNDOEFVQ-0003',
  hostedUrl: 'https://invoice.stripe.com/i/in_1',
  sent: true,
  paymentsInvoiceId,
  paymentsInvoiceNumber: paymentsInvoiceId ? 'ANCILE-INV-000130' : null,
});

describe('buildActivity', () => {
  const open = link({});
  const paidOneTime = link({
    id: 'l2',
    paymentLinkId: 2,
    kind: 'CUSTOM',
    description: 'Link test fee',
    status: 'PAID',
    url: null,
    paidAt: '2026-12-22T12:00:00.000Z',
    createdAt: '2026-12-22T11:00:00.000Z',
    invoice: sentInvoice(null),
  });
  const paidPackage = link({
    id: 'l3',
    paymentLinkId: 3,
    status: 'PAID',
    url: null,
    createdAt: '2026-12-12T09:00:00.000Z',
    invoice: sentInvoice('inv-32'),
  });
  const invoices = [invoice('inv-32', '2026-12-12T10:00:00.000Z'), invoice('inv-31', '2026-12-06T10:00:00.000Z', 'open')];

  it('All: invoices (a paid link as its invoice) and the links not paid, newest first', () => {
    const { all } = buildActivity(invoices, [open, paidOneTime, paidPackage]);
    expect(all.map((row) => row.key)).toEqual([
      'link:l1',
      'stripe:l2',
      'invoice:inv-32',
      'invoice:inv-31',
    ]);
    const linked = all.find((row) => row.key === 'invoice:inv-32');
    expect(linked?.kind === 'invoice' && linked.link?.paymentLinkId).toBe(3);
  });

  it('Invoices: BM invoices plus the Stripe invoice of a one-time link; Payment links: every link', () => {
    const views = buildActivity(invoices, [open, paidOneTime, paidPackage]);
    expect(views.invoices.map((row) => row.key)).toEqual(['stripe:l2', 'invoice:inv-32', 'invoice:inv-31']);
    expect(views.links.map((row) => row.key)).toEqual(['link:l1', 'link:l2', 'link:l3']);
  });

  it("a paid link whose BM invoice isn't listed (filtered out) still shows in All", () => {
    const { all } = buildActivity([], [paidPackage]);
    expect(all.map((row) => row.key)).toEqual(['link:l3']);
  });
});

describe('filterByStatus', () => {
  const rows = buildActivity(
    [invoice('a', '2026-12-12T10:00:00.000Z'), invoice('b', '2026-12-10T10:00:00.000Z'), invoice('c', '2026-12-08T10:00:00.000Z', 'failed')],
    [link({}), link({ id: 'x', status: 'EXPIRED', url: null }), link({ id: 'y', status: 'PROCESSING', url: null })],
  ).all;

  it('a link reads as an invoice status: active → open, settling → ACH processing', () => {
    expect(filterByStatus(rows, 'open').map((r) => r.key)).toEqual(['link:l1']);
    expect(filterByStatus(rows, 'pending_ach').map((r) => r.key)).toEqual(['link:y']);
    expect(filterByStatus(rows, 'expired').map((r) => r.key)).toEqual(['link:x']);
    expect(filterByStatus(rows, 'paid')).toHaveLength(2);
  });

  it('last paid / last failed: the newest one', () => {
    expect(filterByStatus(rows, 'last_paid').map((r) => r.key)).toEqual(['invoice:a']);
    expect(filterByStatus(rows, 'last_failed').map((r) => r.key)).toEqual(['invoice:c']);
    expect(activityStatusOf(rows[0] as (typeof rows)[number])).toBe('open');
  });
});

describe('a refunded Stripe invoice', () => {
  it('reads as refunded', () => {
    const refunded = link({
      status: 'PAID',
      url: null,
      invoice: sentInvoice(null),
      refund: { amountCents: 100, reason: 'client_request', notes: null, at: '2026-12-23T09:00:00.000Z', by: 'R M' },
    });
    const [row] = buildActivity([], [refunded]).invoices;
    expect(row && activityStatusOf(row)).toBe('refunded');
  });
});

describe('linkMatches', () => {
  const l = link({ paymentLinkId: 12, invoice: sentInvoice(null), couponId: 'SUMMER25' });
  const none = { search: '', dateFrom: '', dateTo: '' };

  it('by number, what it is for, its invoice or coupon', () => {
    expect(paymentLinkNumber(l)).toBe('PL-0012');
    expect(linkMatches(l, { ...none, search: 'pl-0012' })).toBe(true);
    expect(linkMatches(l, { ...none, search: 'regular' })).toBe(true);
    expect(linkMatches(l, { ...none, search: 'YNDOEFVQ' })).toBe(true);
    expect(linkMatches(l, { ...none, search: 'summer' })).toBe(true);
    expect(linkMatches(l, { ...none, search: 'nothing' })).toBe(false);
  });

  it('by the day it was made', () => {
    expect(linkMatches(l, { ...none, dateFrom: '2026-12-23', dateTo: '2026-12-23' })).toBe(true);
    expect(linkMatches(l, { ...none, dateFrom: '2026-12-24' })).toBe(false);
    expect(linkMatches(l, { ...none, dateTo: '2026-12-22' })).toBe(false);
  });
});
