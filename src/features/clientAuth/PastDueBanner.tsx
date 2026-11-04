import { AlertTriangle, ArrowRight, ExternalLink } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { ClientCardAccount, ClientPastDueInvoice } from '@/features/clientAuth/api';
import { formatMoney } from '@/features/clientAuth/paymentMethodDisplay';
import { cn } from '@/lib/utils';

interface PastDueBannerProps {
  accounts: ClientCardAccount[];
  /** Account names are shown when the user manages more than one. */
  showAccountName: boolean;
  onPay: (account: ClientCardAccount, invoice: ClientPastDueInvoice) => void;
}

/**
 * Shown while a card renewal has failed: what's owed, the bank's reason,
 * and "Update Payment Method & Pay Now". PAST_DUE (Stripe still retrying,
 * access kept) is a warning; SUSPENDED (retries ran out) is an error.
 */
export function PastDueBanner({ accounts, showAccountName, onPay }: PastDueBannerProps) {
  const items = accounts.flatMap((account) =>
    account.pastDueInvoices.map((invoice) => ({ account, invoice })),
  );
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {items.map(({ account, invoice }) => {
        const suspended = invoice.subscriptionStatus === 'SUSPENDED';
        return (
          <section
            key={invoice.invoiceId}
            role="alert"
            className={cn(
              'relative overflow-hidden rounded-2xl border bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-6',
              suspended ? 'border-red-200' : 'border-amber-200',
            )}
          >
            <span
              aria-hidden
              className={cn('absolute inset-y-0 left-0 w-1', suspended ? 'bg-red-500' : 'bg-amber-400')}
            />
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    suspended ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600',
                  )}
                >
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {suspended ? 'Your subscription is suspended' : 'Your latest payment failed'}
                    {showAccountName ? <span className="font-normal text-slate-500"> · {account.clientName}</span> : null}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {formatMoney(invoice.amountCents, invoice.currency)} for {invoice.planName} is overdue
                    {invoice.failureMessage ? ` — ${invoice.failureMessage}` : ''}.{' '}
                    {suspended
                      ? 'Pay now to restore access right away.'
                      : "We'll retry automatically, but you can pay now to avoid an interruption."}
                  </p>
                  {invoice.hostedInvoiceUrl ? (
                    <a
                      href={invoice.hostedInvoiceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                    >
                      View invoice on Stripe
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </div>
              <Button
                onClick={() => onPay(account, invoice)}
                variant={suspended ? 'destructive' : 'default'}
                className="group shrink-0"
              >
                Update Payment Method &amp; Pay Now
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
