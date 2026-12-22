import { RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';

import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { type InvoiceFilters, useGetInvoicesQuery } from '@/features/billing/api';
import { invoiceViewFilters } from '@/features/billing/billingDisplay';
import { InvoiceExportButton } from '@/features/billing/InvoiceExportButton';
import {
  InvoiceDateRangeButton,
  InvoiceStatusTabs,
  type InvoiceStatusFilter,
} from '@/features/billing/InvoiceHistoryControls';
import { InvoiceSelectionBar } from '@/features/billing/InvoiceSelectionBar';
import { InvoicesTable } from '@/features/billing/InvoicesTable';

/**
 * Client page → Payments: this client's invoices — the Billing page's
 * Invoice history toolbar (view with counts, search, dates, Export, Reset),
 * without the client picker and Sync (this is one client). Each row's ⋮
 * menu sends / downloads it; ticked rows are sent in one email or
 * downloaded as one PDF.
 */
export function ClientPaymentsTab({ clientId }: { clientId: string }) {
  const [status, setStatus] = useState<InvoiceStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // A filter change starts over at page 1 with nothing ticked.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
    setPicked(new Set());
  };
  const filtered = status !== 'all' || search !== '' || dateFrom !== '' || dateTo !== '';
  const resetFilters = () => {
    setStatus('all');
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setPicked(new Set());
  };

  const skip = clientId === '';
  // Everything but the view — the view counts use the same filters.
  const baseFilters: InvoiceFilters = {
    clientId,
    search,
    ...(dateFrom && { dateFrom }),
    ...(dateTo && { dateTo }),
  };
  const filters: InvoiceFilters = { ...baseFilters, ...invoiceViewFilters(status) };
  const invoicesQ = useGetInvoicesQuery({ ...filters, page, pageSize }, { skip });
  // Totals only (one row each) for the view dropdown's counts.
  const allCount = useGetInvoicesQuery({ ...baseFilters, status: 'all', page: 1, pageSize: 1 }, { skip })
    .data?.total;
  const paidCount = useGetInvoicesQuery({ ...baseFilters, status: 'paid', page: 1, pageSize: 1 }, { skip })
    .data?.total;
  const failedCount = useGetInvoicesQuery(
    { ...baseFilters, status: 'failed', page: 1, pageSize: 1 },
    { skip },
  ).data?.total;
  const rows = invoicesQ.data?.rows ?? [];

  return (
    <Card className="flex min-h-[420px] flex-1 flex-col overflow-hidden">
      <div className="shrink-0 space-y-3 p-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <CardTitle>Payments</CardTitle>
          <Button
            type="button"
            variant="outline"
            className="h-9 gap-1.5"
            disabled={!filtered}
            onClick={resetFilters}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <InvoiceStatusTabs
            value={status}
            counts={{
              ...(allCount !== undefined && { all: allCount }),
              ...(paidCount !== undefined && { paid: paidCount }),
              ...(failedCount !== undefined && { failed: failedCount }),
            }}
            onChange={resetToFirstPage(setStatus)}
          />
          <div className="relative min-w-[160px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              placeholder="Search invoices"
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              className="h-9 w-full pl-8"
              aria-label="Search invoices"
            />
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
          <InvoiceExportButton filters={filters} />
        </div>
      </div>

      <InvoiceSelectionBar picked={picked} onClear={() => setPicked(new Set())} />

      <div className="min-h-0 flex-1 overflow-hidden border-t">
        <InvoicesTable
          invoices={rows}
          isLoading={invoicesQ.isLoading || skip}
          isError={invoicesQ.isError}
          onRetry={invoicesQ.refetch}
          showClientColumn={false}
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
