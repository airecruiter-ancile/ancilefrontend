import { ChevronRight, EllipsisVertical, FileDown, Info, Repeat, Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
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
import {
  downloadInvoicePdf,
  useRetryFailedPaymentMutation,
  useSendInvoiceMutation,
} from '@/features/billing/api';
import { RefundInvoiceDialog } from '@/features/billing/RefundInvoiceDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Invoice } from '@/types/domain';

import { formatPeriod, shortDay, shortInvoiceNumber } from './billingDisplay';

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
  /** The row menu (Send, Download, …) opens from a ⋮ button — a client's own
   * Payments tab — instead of the chevron. */
  ellipsisMenu?: boolean;
  /** Row checkboxes (bulk Send / Download): the picked invoice ids. */
  selectedIds?: ReadonlySet<string>;
  onSelectedIdsChange?: (ids: Set<string>) => void;
}

export function InvoicesTable({
  invoices,
  isLoading,
  isError,
  onRetry,
  showClientColumn = true,
  ellipsisMenu = false,
  selectedIds,
  onSelectedIdsChange,
}: InvoicesTableProps) {
  const selectable = selectedIds !== undefined && onSelectedIdsChange !== undefined;
  const pageIds = invoices.map((inv) => inv.id);
  const pickedOnPage = selectable ? pageIds.filter((id) => selectedIds.has(id)).length : 0;
  // Checkboxes stay out of sight until wanted: a row's shows on hover / focus,
  // and once anything is ticked they all show until the selection is cleared.
  const anyPicked = selectable && selectedIds.size > 0;
  const checkboxClass = cn(
    'h-4 w-4 rounded border-gray-300 align-middle accent-primary transition-opacity',
    anyPicked ? 'opacity-100' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
  );
  const togglePage = (checked: boolean) => {
    if (!selectable) return;
    const next = new Set(selectedIds);
    pageIds.forEach((id) => (checked ? next.add(id) : next.delete(id)));
    onSelectedIdsChange(next);
  };
  const toggleRow = (id: string, checked: boolean) => {
    if (!selectable) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectedIdsChange(next);
  };
  const dispatch = useAppDispatch();
  const [refundTarget, setRefundTarget] = useState<Invoice | null>(null);
  const [retryFailedPayment, { isLoading: retrying }] =
    useRetryFailedPaymentMutation();
  const [sendInvoice] = useSendInvoiceMutation();
  const [busy, setBusy] = useState<{ id: string; action: 'send' | 'download' } | null>(null);

  const handleSend = async (invoice: Invoice) => {
    setBusy({ id: invoice.id, action: 'send' });
    try {
      const { sentTo } = await sendInvoice({ invoiceId: invoice.id }).unwrap();
      const number = shortInvoiceNumber(invoice.number) ?? 'Invoice';
      dispatch(
        toastPushed({ variant: 'success', message: `${number} sent to ${sentTo.join(' and ')}.` }),
      );
    } catch (err) {
      const error = parseApiError(err, 'Could not send the invoice.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    } finally {
      setBusy(null);
    }
  };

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
    setBusy({ id: invoice.id, action: 'download' });
    try {
      const blob = await downloadInvoicePdf(invoice.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoice.number ?? `invoice-${invoice.id}`}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoice PDF.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <TableHeader className="sticky top-0 z-10 bg-muted/60 backdrop-blur">
      <TableRow className="group">
        {selectable ? (
          <TableHead className="w-10 pl-4">
            <input
              type="checkbox"
              aria-label="Select the invoices on this page"
              className={checkboxClass}
              checked={pageIds.length > 0 && pickedOnPage === pageIds.length}
              ref={(el) => {
                if (el) el.indeterminate = pickedOnPage > 0 && pickedOnPage < pageIds.length;
              }}
              onChange={(e) => togglePage(e.target.checked)}
            />
          </TableHead>
        ) : null}
        <TableHead className={selectable ? undefined : 'pl-4'}>Invoice</TableHead>
        {showClientColumn ? <TableHead>Client</TableHead> : null}
        <TableHead className="pr-6 text-right">Amount</TableHead>
        <TableHead>Period</TableHead>
        <TableHead>Date</TableHead>
        <TableHead>Status</TableHead>
        <TableHead className="w-12">
          <span className="sr-only">Actions</span>
        </TableHead>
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
            <TableRow
              key={inv.id}
              className="group"
              data-state={selectable && selectedIds.has(inv.id) ? 'selected' : undefined}
            >
              {selectable ? (
                <TableCell className="w-10 pl-4">
                  <input
                    type="checkbox"
                    aria-label={`Select ${shortInvoiceNumber(inv.number) ?? inv.id}`}
                    className={checkboxClass}
                    checked={selectedIds.has(inv.id)}
                    onChange={(e) => toggleRow(inv.id, e.target.checked)}
                  />
                </TableCell>
              ) : null}
              <TableCell className={selectable ? undefined : 'pl-4'}>
                <span className="whitespace-nowrap font-semibold text-primary" title={inv.number ?? inv.id}>
                  {shortInvoiceNumber(inv.number) ?? inv.id.slice(0, 8)}
                </span>
              </TableCell>
              {showClientColumn ? (
                <TableCell>
                  <Link
                    to={`/clients/${inv.clientId}`}
                    className="font-semibold text-foreground hover:underline"
                  >
                    {inv.clientName}
                  </Link>
                  {inv.planName ? (
                    <div className="text-xs text-muted-foreground">{inv.planName}</div>
                  ) : null}
                </TableCell>
              ) : null}
              <TableCell className="whitespace-nowrap pr-6 text-right font-semibold tabular-nums">
                {formatCurrency(inv.amount)}
                <AmountBreakdownTooltip invoice={inv} />
                {inv.refund ? (
                  <div className="text-[10px] font-medium uppercase tracking-wider text-violet-700">
                    −{formatCurrency(inv.refund.amount)} refunded
                  </div>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {formatPeriod(inv.periodStart, inv.periodEnd)}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDateTime(inv.issuedAt)}>
                {shortDay(inv.issuedAt)}
              </TableCell>
              <TableCell>
                <InvoiceStatusBadge status={inv.status} />
              </TableCell>
              <TableCell className="pr-3 text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground"
                      aria-label={`Invoice ${shortInvoiceNumber(inv.number) ?? inv.id} actions`}
                    >
                      {ellipsisMenu ? (
                        <EllipsisVertical className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {inv.status === 'failed' ? (
                      <DropdownMenuItem disabled={retrying} onClick={() => handleRetry(inv)}>
                        <Repeat className="h-4 w-4" />
                        Retry payment
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      disabled={busy?.id === inv.id}
                      onClick={() => void handleSend(inv)}
                    >
                      <Send className="h-4 w-4" />
                      {busy?.id === inv.id && busy.action === 'send' ? 'Sending…' : 'Send invoice'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={busy?.id === inv.id}
                      onClick={() => void handleDownload(inv)}
                    >
                      <FileDown className="h-4 w-4" />
                      {busy?.id === inv.id && busy.action === 'download'
                        ? 'Downloading…'
                        : 'Download PDF'}
                    </DropdownMenuItem>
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
