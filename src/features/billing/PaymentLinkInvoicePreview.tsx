import { FileText, Maximize2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  linkExpiryLabel,
  type Coupon,
  type PaymentLinkClient,
} from '@/features/billing/paymentLinkApi';
import {
  INTERVAL_LABEL,
  describeCoupon,
  formatMoney,
  type PaymentLinkPreview,
} from '@/features/billing/paymentLinkPreview';

/**
 * The invoice the client gets by email once they pay on the link — Stripe
 * numbers and sends it; this shows what will be on it. `onPreview` adds a
 * Preview button (the full-screen view).
 */
export function PaymentLinkInvoicePreview({
  client,
  preview,
  coupon,
  currency,
  expiresInMinutes,
  onPreview,
}: {
  client: PaymentLinkClient | null;
  preview: PaymentLinkPreview;
  coupon: Coupon | null;
  currency: string;
  expiresInMinutes: number;
  onPreview?: () => void;
}) {
  const hasLines = preview.lines.length > 0;
  const money = (cents: number) => formatMoney(cents, currency);

  return (
    <section
      aria-label="Invoice preview"
      className="flex h-full flex-col rounded-xl border bg-card text-sm shadow-sm"
    >
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2 font-semibold">
          <FileText className="h-4 w-4 text-primary" aria-hidden />
          Invoice preview
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            Sent after payment
          </span>
          {onPreview ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={onPreview}
              disabled={!hasLines}
              title={hasLines ? 'Show the invoice full screen' : 'Choose a package or add items first'}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden />
              Preview
            </Button>
          ) : null}
        </div>
      </header>

      <div className="space-y-4 px-4 py-3">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Bill to
          </div>
          {client ? (
            <div className="mt-1 space-y-0.5">
              <div className="font-medium">{client.clientName}</div>
              {client.companyName !== client.clientName ? (
                <div className="text-muted-foreground">{client.companyName}</div>
              ) : null}
              <div className="break-all text-muted-foreground">
                {client.billingEmail ?? 'No email on file'}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-muted-foreground">Pick a client</div>
          )}
        </div>

        <div>
          <div className="grid grid-cols-[1fr_auto] gap-x-3 border-b pb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <span>Description</span>
            <span className="text-right">Amount</span>
          </div>
          {hasLines ? (
            <ul className="divide-y">
              {preview.lines.map((line, index) => (
                <li key={`${line.description}-${index}`} className="grid grid-cols-[1fr_auto] gap-x-3 py-2">
                  <span className="min-w-0">
                    <span className="block break-words">{line.description || 'Untitled item'}</span>
                    <span className="block text-xs text-muted-foreground">
                      {line.quantity} × {money(line.unitCents)}
                      {line.recurring ? '' : preview.renewal ? ' · first invoice only' : ''}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">{money(line.amountCents)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-3 text-muted-foreground">
              Choose a package or add items to see the invoice.
            </p>
          )}
        </div>

        {hasLines ? (
          <dl className="space-y-1.5 border-t pt-3">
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
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <dt>Due on payment</dt>
              <dd className="tabular-nums">{money(preview.totalCents)}</dd>
            </div>
            {preview.renewal ? <RenewalNote renewal={preview.renewal} money={money} /> : null}
          </dl>
        ) : null}
      </div>

      <footer className="mt-auto space-y-1 border-t bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        <p>
          {currency.toLowerCase() === 'usd' ? 'Pay by card or bank (ACH).' : 'Pay by card.'} The link
          works once and expires {linkExpiryLabel(expiresInMinutes)} after it's created.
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
    </section>
  );
}

export function RenewalNote({
  renewal,
  money,
}: {
  renewal: NonNullable<PaymentLinkPreview['renewal']>;
  money: (cents: number) => string;
}) {
  const per = INTERVAL_LABEL[renewal.interval];
  let text: string;
  if (renewal.discountedCents === null) {
    text = `Then ${money(renewal.fullCents)} every ${per}.`;
  } else if (renewal.discountMonths !== null) {
    text = `Then ${money(renewal.discountedCents)} every ${per} while the coupon lasts (${renewal.discountMonths} month${renewal.discountMonths === 1 ? '' : 's'}), ${money(renewal.fullCents)} after.`;
  } else {
    text = `Then ${money(renewal.discountedCents)} every ${per}.`;
  }
  return <p className="text-xs text-muted-foreground">{text}</p>;
}
