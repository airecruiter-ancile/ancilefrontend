import { Copy, FileDown, FileText, Link2, Repeat, Send } from 'lucide-react';
import type { ReactNode } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { InvoiceStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { paymentLinkNumber, type ActivityRow } from '@/features/billing/billingActivity';
import { formatPeriod, shortInvoiceNumber } from '@/features/billing/billingDisplay';
import { BanknoteArrowDown } from '@/features/billing/InvoicesTable';
import { linkExpiryLabel, type PaymentLinkListItem } from '@/features/billing/paymentLinkApi';
import { formatMoney } from '@/features/billing/paymentLinkPreview';
import {
  SUBSCRIPTION_STATUS_LABEL,
  paymentLinkInvoiceNote,
  paymentLinkKindLabel,
} from '@/features/billing/paymentLinkDisplay';
import { PaymentLinkStatusBadge } from '@/features/billing/PaymentLinkStatusBadge';
import type { InvoiceActions } from '@/features/billing/useInvoiceActions';
import { toastPushed } from '@/features/ui/toastSlice';
import { copyToClipboard } from '@/lib/clipboard';
import { formatCurrency, formatDateTime } from '@/lib/format';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function LinkFields({ link }: { link: PaymentLinkListItem }) {
  return (
    <>
      <Field label="Payment link">
        {paymentLinkNumber(link)} · <PaymentLinkStatusBadge status={link.status} />
        {link.stripeMode === 'test' ? (
          <span className="ml-1.5 text-xs text-muted-foreground">Test mode</span>
        ) : null}
      </Field>
      <Field label="Made">
        {formatDateTime(link.createdAt)}
        {link.createdBy ? ` · by ${link.createdBy.name}` : ''}
      </Field>
      <Field label="Expiry">
        {link.status === 'OPEN' ? 'Expires ' : link.status === 'EXPIRED' ? 'Expired ' : 'Was valid until '}
        {formatDateTime(link.expiresAt)}
        <span className="text-muted-foreground"> · {linkExpiryLabel(link.expiresInMinutes)} link</span>
      </Field>
      {link.couponId ? <Field label="Coupon">{link.couponId}</Field> : null}
      {link.subscription ? (
        <Field label="Subscription">
          SUB-{link.subscription.subscriptionId} ·{' '}
          {SUBSCRIPTION_STATUS_LABEL[link.subscription.status] ?? link.subscription.status}
        </Field>
      ) : null}
    </>
  );
}

/**
 * Client page → Billing → View: one record in full — a BM invoice, or the
 * invoice Stripe issued for a paid one-time link (each with Send / Refund,
 * and Download PDF in the Invoices view — elsewhere "View in Invoices" goes
 * there, filtered to it), or a payment link (copy / open while it can be
 * paid; "View invoice" once paid).
 */
export function BillingRecordDialog({
  row,
  onOpenChange,
  actions,
  allowDownload,
  onViewInvoice,
}: {
  row: ActivityRow | null;
  onOpenChange: (open: boolean) => void;
  actions: InvoiceActions;
  /** Download PDF — only when opened from the Invoices view. */
  allowDownload: boolean;
  /** Opens the Invoices view searched for this invoice number. */
  onViewInvoice: (invoiceNumber: string) => void;
}) {
  const dispatch = useAppDispatch();
  const copyLink = (url: string) => {
    copyToClipboard(url)
      .then(() => dispatch(toastPushed({ variant: 'success', message: 'Link copied.' })))
      .catch(() => dispatch(toastPushed({ variant: 'destructive', message: "Couldn't copy link." })));
  };

  let title = '';
  let description = '';
  let body: ReactNode = null;
  let footer: ReactNode = null;
  const viewInvoiceButton = (invoiceNumber: string, label = 'View in Invoices') => (
    <Button
      variant="outline"
      onClick={() => {
        onOpenChange(false);
        onViewInvoice(invoiceNumber);
      }}
    >
      <FileText className="h-4 w-4" />
      {label}
    </Button>
  );

  if (row?.kind === 'invoice') {
    const inv = row.invoice;
    const busy = actions.busy?.id === inv.id ? actions.busy.action : null;
    title = shortInvoiceNumber(inv.number) ?? 'Invoice';
    description = inv.planName ?? 'Invoice';
    body = (
      <dl className="divide-y">
        <Field label="Status">
          <InvoiceStatusBadge status={inv.status} />
        </Field>
        <Field label="Amount">
          <span className="font-semibold tabular-nums">{formatCurrency(inv.amount)}</span>
          {inv.setupFee !== undefined || inv.surcharge !== undefined ? (
            <span className="block text-xs text-muted-foreground">
              {inv.setupFee !== undefined ? `incl. ${formatCurrency(inv.setupFee)} setup fee` : ''}
              {inv.setupFee !== undefined && inv.surcharge !== undefined ? ' · ' : ''}
              {inv.surcharge !== undefined
                ? `incl. ${formatCurrency(inv.surcharge)} card fee (3%)`
                : ''}
            </span>
          ) : null}
        </Field>
        <Field label="Billing period">{formatPeriod(inv.periodStart, inv.periodEnd)}</Field>
        <Field label="Issued">{formatDateTime(inv.issuedAt)}</Field>
        {inv.refund ? (
          <Field label="Refund">
            −{formatCurrency(inv.refund.amount)}
            {` · ${formatDateTime(inv.refund.at)}`}
          </Field>
        ) : null}
        {row.link ? <LinkFields link={row.link} /> : null}
      </dl>
    );
    footer = (
      <>
        {inv.status === 'failed' ? (
          <Button
            variant="outline"
            disabled={actions.retrying}
            onClick={() => void actions.retry(inv)}
          >
            <Repeat className="h-4 w-4" />
            Retry payment
          </Button>
        ) : null}
        {inv.status === 'paid' ? (
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              onOpenChange(false);
              actions.refund(inv);
            }}
          >
            <BanknoteArrowDown className="h-4 w-4" />
            Refund
          </Button>
        ) : null}
        {allowDownload ? (
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => void actions.download(inv)}
          >
            <FileDown className="h-4 w-4" />
            {busy === 'download' ? 'Downloading…' : 'Download PDF'}
          </Button>
        ) : (
          viewInvoiceButton(shortInvoiceNumber(inv.number) ?? inv.id)
        )}
        <Button disabled={busy !== null} onClick={() => void actions.send(inv)}>
          <Send className="h-4 w-4" />
          {busy === 'send' ? 'Sending…' : 'Send invoice'}
        </Button>
      </>
    );
  } else if (row?.kind === 'stripe_invoice') {
    const { link } = row;
    title = link.invoice?.number ?? 'Stripe invoice';
    description = link.description;
    body = (
      <dl className="divide-y">
        <Field label="Status">
          <InvoiceStatusBadge status={link.refund ? 'refunded' : 'paid'} />
        </Field>
        <Field label="Amount">
          <span className="font-semibold tabular-nums">
            {link.amountDueCents !== null ? formatMoney(link.amountDueCents, link.currency) : '—'}
          </span>
        </Field>
        <Field label="Paid">{link.paidAt ? formatDateTime(link.paidAt) : '—'}</Field>
        <Field label="Sent to">{link.billingEmail}</Field>
        <Field label="Issued by">
          Stripe — a one-time payment, so there's no BM invoice for it.
        </Field>
        {link.refund ? (
          <Field label="Refund">
            −{formatMoney(link.refund.amountCents, link.currency)} ·{' '}
            {formatDateTime(link.refund.at)} · by {link.refund.by}
          </Field>
        ) : null}
        <LinkFields link={link} />
      </dl>
    );
    const busy = actions.busy?.id === link.id ? actions.busy.action : null;
    footer = (
      <>
        {link.refund === null ? (
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              onOpenChange(false);
              actions.refundLinkInvoice(link);
            }}
          >
            <BanknoteArrowDown className="h-4 w-4" />
            Refund
          </Button>
        ) : null}
        {allowDownload ? (
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => void actions.downloadLinkInvoice(link)}
          >
            <FileDown className="h-4 w-4" />
            {busy === 'download' ? 'Downloading…' : 'Download PDF'}
          </Button>
        ) : (
          viewInvoiceButton(link.invoice?.number ?? '')
        )}
        <Button disabled={busy !== null} onClick={() => void actions.sendLinkInvoice(link)}>
          <Send className="h-4 w-4" />
          {busy === 'send' ? 'Sending…' : 'Send invoice'}
        </Button>
      </>
    );
  } else if (row?.kind === 'link') {
    const { link } = row;
    title = paymentLinkNumber(link);
    description = link.description;
    body = (
      <dl className="divide-y">
        <Field label="For">
          {link.description}
          <span className="block text-xs text-muted-foreground">{paymentLinkKindLabel(link)}</span>
        </Field>
        <Field label="Amount">
          <span className="font-semibold tabular-nums">
            {link.amountDueCents !== null ? formatMoney(link.amountDueCents, link.currency) : '—'}
          </span>
        </Field>
        <LinkFields link={link} />
        {link.paidAt ? <Field label="Paid">{formatDateTime(link.paidAt)}</Field> : null}
        <Field label="Invoice">
          {paymentLinkInvoiceNote(link)}
          <span className="block text-xs text-muted-foreground">Sent to {link.billingEmail}</span>
        </Field>
      </dl>
    );
    footer = (
      <>
        {link.invoice?.sent
          ? viewInvoiceButton(
              shortInvoiceNumber(link.invoice.paymentsInvoiceNumber ?? undefined) ??
                link.invoice.number ??
                '',
              'View invoice',
            )
          : null}
        {link.url ? (
          <>
            <Button variant="outline" onClick={() => copyLink(link.url as string)}>
              <Copy className="h-4 w-4" />
              Copy link
            </Button>
            <Button asChild>
              <a href={link.url} target="_blank" rel="noreferrer">
                <Link2 className="h-4 w-4" />
                Open link
              </a>
            </Button>
          </>
        ) : null}
      </>
    );
  }

  return (
    <Dialog open={row !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {body}
        {footer ? <DialogFooter className="flex-wrap gap-2 sm:space-x-0">{footer}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}
