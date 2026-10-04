import { FileDown, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { InvoiceStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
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
              <TableCell>{formatDate(inv.issuedAt)}</TableCell>
              <TableCell className="text-center">
                <InvoiceStatusBadge status={inv.status} />
              </TableCell>
              <TableCell className="text-center">
                <TooltipProvider delayDuration={300}>
                  <div className="flex items-center justify-center gap-1">
                    {inv.status === 'failed' ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() => handleRetry(inv)}
                            disabled={retrying}
                          >
                            <Repeat className="h-5 w-5" />
                            <span className="sr-only">Retry payment</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Retry payment</TooltipContent>
                      </Tooltip>
                    ) : null}
                    {inv.status === 'paid' ? (
                      <>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => handleDownload(inv)}
                            >
                              <FileDown className="h-5 w-5" />
                              <span className="sr-only">Download PDF</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Download PDF</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => setRefundTarget(inv)}
                            >
                              <BanknoteArrowDown className="h-5 w-5" />
                              <span className="sr-only">Refund</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Refund</TooltipContent>
                        </Tooltip>
                      </>
                    ) : null}
                    {inv.status === 'refunded' ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => handleDownload(inv)}
                          >
                            <FileDown className="h-5 w-5" />
                            <span className="sr-only">Download PDF</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Download PDF</TooltipContent>
                      </Tooltip>
                    ) : null}
                  </div>
                </TooltipProvider>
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
