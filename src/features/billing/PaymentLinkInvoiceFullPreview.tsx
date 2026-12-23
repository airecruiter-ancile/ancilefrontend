import { FileText } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  linkExpiryLabel,
  type Coupon,
  type PaymentLinkClient,
} from '@/features/billing/paymentLinkApi';
import { RenewalNote } from '@/features/billing/PaymentLinkInvoicePreview';
import {
  describeCoupon,
  formatMoney,
  type PaymentLinkPreview,
} from '@/features/billing/paymentLinkPreview';

/**
 * Create Payment Link → Preview: the invoice the client gets once they pay,
 * full screen and laid out as the document — bill to, the lines with their
 * quantity and unit price, the totals and what renews. Stripe numbers and
 * sends the real one; nothing here is created.
 */
export function PaymentLinkInvoiceFullPreview({
  open,
  onOpenChange,
  client,
  preview,
  coupon,
  currency,
  expiresInMinutes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: PaymentLinkClient | null;
  preview: PaymentLinkPreview;
  coupon: Coupon | null;
  currency: string;
  expiresInMinutes: number;
}) {
  const money = (cents: number) => formatMoney(cents, currency);
  const payBy = currency.toLowerCase() === 'usd' ? 'Card or bank (ACH)' : 'Card';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[calc(100dvh-2rem)] max-h-none flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="shrink-0 border-b px-6 py-4 text-left">
          <DialogTitle>Invoice preview</DialogTitle>
          <DialogDescription>
            What the client is emailed once they pay on the link — Stripe numbers and sends it.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 p-4 scrollbar-thin sm:p-8">
          <article
            aria-label="Invoice"
            className="mx-auto max-w-3xl rounded-xl border bg-card p-6 text-sm shadow-sm sm:p-10"
          >
            <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
              <div>
                <div className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                  <FileText className="h-6 w-6 text-primary" aria-hidden />
                  Invoice
                </div>
                <p className="mt-1 text-muted-foreground">Number assigned by Stripe on payment</p>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                Sent after payment
              </span>
            </header>

            <div className="grid gap-6 border-b py-6 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Bill to
                </div>
                {client ? (
                  <div className="mt-1.5 space-y-0.5">
                    <div className="text-base font-medium">{client.clientName}</div>
                    {client.companyName !== client.clientName ? (
                      <div className="text-muted-foreground">{client.companyName}</div>
                    ) : null}
                    <div className="break-all text-muted-foreground">
                      {client.billingEmail ?? 'No email on file'}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 text-muted-foreground">Pick a client</div>
                )}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 sm:justify-self-end">
                <dt className="text-muted-foreground">Issued</dt>
                <dd>On payment</dd>
                <dt className="text-muted-foreground">Pay by</dt>
                <dd>{payBy}</dd>
                <dt className="text-muted-foreground">Link expires</dt>
                <dd>{linkExpiryLabel(expiresInMinutes)} after it's created</dd>
                <dt className="text-muted-foreground">Currency</dt>
                <dd className="uppercase">{currency}</dd>
              </dl>
            </div>

            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="py-3 pr-3 font-medium">Description</th>
                  <th className="w-16 py-3 pr-3 text-right font-medium">Qty</th>
                  <th className="w-28 py-3 pr-3 text-right font-medium">Unit price</th>
                  <th className="w-28 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.lines.map((line, index) => (
                  <tr key={`${line.description}-${index}`} className="align-top">
                    <td className="py-3 pr-3">
                      <span className="block break-words font-medium">
                        {line.description || 'Untitled item'}
                      </span>
                      {!line.recurring && preview.renewal ? (
                        <span className="text-xs text-muted-foreground">First invoice only</span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums">{line.quantity}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{money(line.unitCents)}</td>
                    <td className="py-3 text-right tabular-nums">{money(line.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="ml-auto mt-4 max-w-xs space-y-2 border-t pt-4">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{money(preview.subtotalCents)}</dd>
              </div>
              {coupon && !preview.couponNotApplicable ? (
                <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-400">
                  <dt className="min-w-0">
                    <span className="block truncate" title={coupon.name ?? coupon.id}>
                      {coupon.name ?? coupon.id}
                    </span>
                    <span className="block text-xs opacity-80">{describeCoupon(coupon)}</span>
                  </dt>
                  <dd className="tabular-nums">−{money(preview.discountCents)}</dd>
                </div>
              ) : null}
              {preview.couponNotApplicable ? (
                <p className="text-xs text-destructive">
                  This coupon is in another currency — it won't apply.
                </p>
              ) : null}
              <div className="flex justify-between border-t pt-2 text-lg font-semibold">
                <dt>Due on payment</dt>
                <dd className="tabular-nums">{money(preview.totalCents)}</dd>
              </div>
              {preview.renewal ? <RenewalNote renewal={preview.renewal} money={money} /> : null}
            </dl>

            <footer className="mt-8 space-y-1 border-t pt-4 text-xs text-muted-foreground">
              <p>
                The link works once and expires {linkExpiryLabel(expiresInMinutes)} after it's
                created.
              </p>
              <p>
                Stripe emails the paid invoice
                {client?.billingEmail ? (
                  <>
                    {' '}
                    to <span className="font-medium text-foreground">{client.billingEmail}</span>
                  </>
                ) : null}
                .
              </p>
            </footer>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
