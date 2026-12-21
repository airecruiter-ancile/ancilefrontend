import { FileDown, Send, X } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  downloadInvoicesPdf,
  useGetInvoicesQuery,
  useSendInvoicesMutation,
} from '@/features/billing/api';
import { InvoiceDateRangeButton } from '@/features/billing/InvoiceHistoryControls';
import { InvoicesTable } from '@/features/billing/InvoicesTable';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

/** As many as the backend takes at once (Send / Download several). */
const MAX_PICKED = 50;

/**
 * Client page → Payments: this client's invoices (`GET billing/invoices`
 * filtered to the client, and to a date range when one is set), each with
 * Send / Download in its ⋮ menu — and, for the ones ticked, Send (one email,
 * every PDF attached) and Download (one PDF).
 */
export function ClientPaymentsTab({ clientId }: { clientId: string }) {
  const dispatch = useAppDispatch();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'send' | 'download' | null>(null);
  const [sendInvoices] = useSendInvoicesMutation();

  const invoicesQ = useGetInvoicesQuery(
    {
      clientId,
      page,
      pageSize,
      ...(dateFrom && { dateFrom }),
      ...(dateTo && { dateTo }),
    },
    { skip: clientId === '' },
  );
  const rows = invoicesQ.data?.rows ?? [];
  const tooMany = picked.size > MAX_PICKED;

  const handleSend = async () => {
    setBusy('send');
    try {
      const { sentTo } = await sendInvoices({ invoiceIds: [...picked] }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${picked.size === 1 ? 'Invoice' : `${picked.size} invoices`} sent to ${sentTo.join(' and ')}.`,
        }),
      );
      setPicked(new Set());
    } catch (err) {
      const error = parseApiError(err, 'Could not send the invoices.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    setBusy('download');
    try {
      const blob = await downloadInvoicesPdf([...picked]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoices-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoices.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="flex min-h-[420px] flex-1 flex-col overflow-hidden">
      <CardHeader className="flex shrink-0 flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
        <div className="space-y-1.5">
          <CardTitle>Payments</CardTitle>
          <CardDescription>
            This client's invoices — tick several to send them in one email or download them as
            one PDF.
          </CardDescription>
        </div>
        <InvoiceDateRangeButton
          dateFrom={dateFrom}
          dateTo={dateTo}
          onChange={(range) => {
            setDateFrom(range.dateFrom);
            setDateTo(range.dateTo);
            setPage(1);
            setPicked(new Set());
          }}
        />
      </CardHeader>

      {picked.size > 0 ? (
        <div
          role="region"
          aria-label="Selected invoices"
          className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-primary/5 px-4 py-2 text-sm"
        >
          <span className="font-medium">
            {picked.size} selected
            {tooMany ? (
              <span className="ml-2 font-normal text-destructive">
                — at most {MAX_PICKED} at once
              </span>
            ) : null}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={busy !== null || tooMany}
              onClick={() => void handleSend()}
            >
              <Send className="h-3.5 w-3.5" />
              {busy === 'send' ? 'Sending…' : 'Send'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={busy !== null || tooMany}
              onClick={() => void handleDownload()}
            >
              <FileDown className="h-3.5 w-3.5" />
              {busy === 'download' ? 'Downloading…' : 'Download PDFs'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8"
              disabled={busy !== null}
              onClick={() => setPicked(new Set())}
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden border-t">
        <InvoicesTable
          invoices={rows}
          isLoading={invoicesQ.isLoading || clientId === ''}
          isError={invoicesQ.isError}
          onRetry={invoicesQ.refetch}
          showClientColumn={false}
          ellipsisMenu
          selectedIds={picked}
          onSelectedIdsChange={setPicked}
        />
      </div>
      {!invoicesQ.isLoading && !invoicesQ.isError && invoicesQ.data && rows.length > 0 ? (
        <PaginationFooter
          page={invoicesQ.data.page}
          totalPages={invoicesQ.data.totalPages}
          total={invoicesQ.data.total}
          onPageChange={setPage}
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}
    </Card>
  );
}
