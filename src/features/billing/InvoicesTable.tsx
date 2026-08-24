import { FileDown, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { InvoiceStatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { selectSession } from '@/features/auth/authSlice';
import { useRetryFailedPaymentMutation } from '@/features/billing/api';
import { RefundInvoiceDialog } from '@/features/billing/RefundInvoiceDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Invoice } from '@/types/domain';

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
  const session = useAppSelector(selectSession);
  const [refundTarget, setRefundTarget] = useState<Invoice | null>(null);
  const [retryFailedPayment, { isLoading: retrying }] =
    useRetryFailedPaymentMutation();

  const handleRetry = async (invoice: Invoice) => {
    try {
      await retryFailedPayment({
        invoiceId: invoice.id,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${invoice.id} retry succeeded. Stripe webhook fired.`,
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

  const handleDownload = (invoice: Invoice) => {
    dispatch(
      toastPushed({
        variant: 'info',
        message: `Downloading PDF for ${invoice.id}… (Phase 2: served via signed Stripe URL)`,
      }),
    );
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
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            {showClientColumn ? <TableHead>Customer</TableHead> : null}
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Period</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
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
              <TableCell className="text-right tabular-nums">
                {formatCurrency(inv.amount)}
                {inv.refund ? (
                  <div className="text-[10px] font-medium uppercase tracking-wider text-violet-700">
                    −{formatCurrency(inv.refund.amount)} refunded
                  </div>
                ) : null}
              </TableCell>
              <TableCell>{inv.period}</TableCell>
              <TableCell>{formatDate(inv.issuedAt)}</TableCell>
              <TableCell>
                <InvoiceStatusBadge status={inv.status} />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  {inv.status === 'failed' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleRetry(inv)}
                      disabled={retrying}
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  ) : null}
                  {inv.status === 'paid' ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDownload(inv)}
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setRefundTarget(inv)}
                      >
                        Refund
                      </Button>
                    </>
                  ) : null}
                  {inv.status === 'refunded' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDownload(inv)}
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                  ) : null}
                </div>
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
