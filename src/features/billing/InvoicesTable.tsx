import { EllipsisVertical, FileDown, Info, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { DateTimeStack } from '@/components/DateTimeStack';
import { EmptyState } from '@/components/EmptyState';
import { InvoiceStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { selectAccessToken } from '@/features/auth/authSlice';
import { downloadInvoicePdf, useRetryFailedPaymentMutation } from '@/features/billing/api';
import { RefundInvoiceDialog } from '@/features/billing/RefundInvoiceDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Invoice } from '@/types/domain';

function BanknoteArrowDown({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01" />
      <path d="M18 12h.01" />
      <path d="M18 14v4" />
      <path d="M16 16l2 2 2-2" />
    </svg>
  );
}

/**
 * A cycle-1 invoice's own `amount` is package price + a one-time setup fee
 * + a 3% card-processing surcharge, combined — this breakdown was
 * previously only ever shown live on the checkout screen itself
 * (ChangePlanDialog's sibling PaymentStep components), then discarded once
 * checkout completed, with no way to see it again afterward. `setupFee`/
 * `surcharge` are only ever set on a first-cycle row (see Invoice's own
 * doc comment) — every later renewal invoice has neither, so this icon
 * only renders when there's actually a breakdown behind the total.
 */
function AmountBreakdownTooltip({ invoice }: { invoice: Invoice }) {
  if (invoice.setupFee === undefined && invoice.surcharge === undefined) {
    return null;
  }
  const packagePrice = invoice.amount - (invoice.setupFee ?? 0) - (invoice.surcharge ?? 0);
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Info className="ml-1 inline h-3 w-3 shrink-0 cursor-help align-text-top text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent className="space-y-1">
          <div className="flex justify-between gap-4 text-xs">
            <span>Package price</span>
            <span className="tabular-nums">{formatCurrency(packagePrice)}</span>
          </div>
          {invoice.setupFee !== undefined ? (
            <div className="flex justify-between gap-4 text-xs">
              <span>Setup fee</span>
              <span className="tabular-nums">{formatCurrency(invoice.setupFee)}</span>
            </div>
          ) : null}
          {invoice.surcharge !== undefined ? (
            <div className="flex justify-between gap-4 text-xs">
              <span>Card processing fee (3%)</span>
              <span className="tabular-nums">{formatCurrency(invoice.surcharge)}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 border-t border-border pt-1 text-xs font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatCurrency(invoice.amount)}</span>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface InvoicesTableProps {
  invoices: Invoice[];
  isLoading: boolean;
  isError: boolean;
  onRetry?: () => void;
  showClientColumn?: boolean;
}

export function InvoicesTable({
  invoices,
  isLoading,
  isError,
  onRetry,
  showClientColumn = true,
}: InvoicesTableProps) {
  const dispatch = useAppDispatch();
  const accessToken = useAppSelector(selectAccessToken);
  const [refundTarget, setRefundTarget] = useState<Invoice | null>(null);
  const [retryFailedPayment, { isLoading: retrying }] =
    useRetryFailedPaymentMutation();

  const handleRetry = async (invoice: Invoice) => {
    try {
      await retryFailedPayment({ invoiceId: invoice.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${invoice.id} payment retry succeeded.`,
        }),
      );
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Payment retry failed.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  const handleDownload = async (invoice: Invoice) => {
    try {
      const blob = await downloadInvoicePdf(accessToken, invoice.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${invoice.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoice PDF.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  const header = (
    <TableHeader className="sticky top-0 z-10 bg-card">
      <TableRow>
        <TableHead>Invoice</TableHead>
        {showClientColumn ? <TableHead>Client</TableHead> : null}
        <TableHead className="text-right pr-6">Amount</TableHead>
        <TableHead>Period</TableHead>
        <TableHead>Date</TableHead>
        <TableHead className="text-center">Status</TableHead>
        <TableHead className="text-center">Actions</TableHead>
      </TableRow>
    </TableHeader>
  );

  if (isLoading) {
    // Column headers show straight away; only the rows are placeholders.
    return (
      <Table wrapperClassName="h-full scrollbar-hide">
        {header}
        <TableBody>
          {Array.from({ length: 4 }).map((_, i) => (
            <TableRow key={i} className="hover:bg-transparent">
              <TableCell colSpan={100} className="py-3">
                <Skeleton className="h-8 w-full" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }

  if (isError) {
    return (
      <EmptyState
        title="Couldn't load invoices"
        description="Something went wrong fetching billing data."
        action={
          onRetry ? (
            <Button variant="outline" onClick={onRetry}>
              Retry
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (invoices.length === 0) {
    return (
      <EmptyState
        title="No invoices yet"
        description="Invoices appear here once Stripe finalises the first billing cycle."
      />
    );
  }

  return (
    <>
      <Table wrapperClassName="h-full scrollbar-hide">
        {header}
        <TableBody>
          {invoices.map((inv) => (
            <TableRow key={inv.id}>
              <TableCell className="font-mono text-xs">{inv.id}</TableCell>
              {showClientColumn ? (
                <TableCell>
                  <Link
                    to={`/clients/${inv.clientId}`}
                    className="font-medium text-foreground hover:underline"
                  >
                    {inv.clientName}
                  </Link>
                </TableCell>
              ) : null}
              <TableCell className="text-right tabular-nums pr-6">
                {formatCurrency(inv.amount)}
                <AmountBreakdownTooltip invoice={inv} />
                {inv.refund ? (
                  <div className="text-[10px] font-medium uppercase tracking-wider text-violet-700">
                    −{formatCurrency(inv.refund.amount)} refunded
                  </div>
                ) : null}
              </TableCell>
              <TableCell>
                <div className="flex flex-col leading-tight">
                  <span>{formatDate(inv.periodStart)}</span>
                  <span className="text-muted-foreground">to {formatDate(inv.periodEnd)}</span>
                </div>
              </TableCell>
              <TableCell><DateTimeStack value={inv.issuedAt} /></TableCell>
              <TableCell className="text-center">
                <InvoiceStatusBadge status={inv.status} />
              </TableCell>
              <TableCell className="text-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      aria-label={`Invoice ${inv.id} actions`}
                    >
                      <EllipsisVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {inv.status === 'failed' ? (
                      <DropdownMenuItem disabled={retrying} onClick={() => handleRetry(inv)}>
                        <Repeat className="h-4 w-4" />
                        Retry payment
                      </DropdownMenuItem>
                    ) : null}
                    {inv.status === 'paid' || inv.status === 'refunded' ? (
                      <DropdownMenuItem onClick={() => handleDownload(inv)}>
                        <FileDown className="h-4 w-4" />
                        Download PDF
                      </DropdownMenuItem>
                    ) : null}
                    {inv.status === 'paid' ? (
                      <DropdownMenuItem
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onClick={() => setRefundTarget(inv)}
                      >
                        <BanknoteArrowDown className="h-4 w-4" />
                        Refund
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <RefundInvoiceDialog
        invoice={refundTarget}
        open={refundTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRefundTarget(null);
        }}
      />
    </>
  );
}
