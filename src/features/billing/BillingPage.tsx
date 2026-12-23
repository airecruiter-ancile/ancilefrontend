
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  Link2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { StatCard } from '@/components/StatCard';
import { SyncWithStripeButton } from '@/components/SyncWithStripeButton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

import {
  type InvoiceFilters,
  useGetBillingKpisQuery,
  useGetInvoicesQuery,
} from '@/features/billing/api';
import { CreatePaymentLinkDialog } from '@/features/billing/CreatePaymentLinkDialog';
import { InvoiceClientFilter } from '@/features/billing/InvoiceClientFilter';
import { InvoiceExportButton } from '@/features/billing/InvoiceExportButton';
import {
  InvoiceDateRangeButton,
  InvoiceStatusTabs,
  type InvoiceStatusFilter,
} from '@/features/billing/InvoiceHistoryControls';
import { InvoiceSelectionBar } from '@/features/billing/InvoiceSelectionBar';
import { InvoicesTable } from '@/features/billing/InvoicesTable';
import { invoiceViewFilters } from '@/features/billing/billingDisplay';
import { WebhookStatusPanel } from '@/features/billing/WebhookStatusPanel';
import { formatCurrency, formatPercent } from '@/lib/format';

export default function BillingPage() {
  const kpis = useGetBillingKpisQuery().data;
  const [status, setStatus] = useState<InvoiceStatusFilter>('all');
  const [clientId, setClientId] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [paymentLinkOpen, setPaymentLinkOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // A filter change starts over at page 1 with nothing ticked.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
    setPicked(new Set());
  };

  const filtered =
    status !== 'all' || clientId !== null || dateFrom !== '' || dateTo !== '' || search !== '';
  const resetFilters = () => {
    setStatus('all');
    setClientId(null);
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
    setPicked(new Set());
  };

  // Everything but the status — the tab counts use the same filters.
  const baseFilters: InvoiceFilters = {
    ...(clientId !== null && { clientId }),
    ...(dateFrom && { dateFrom }),
    ...(dateTo && { dateTo }),
    search,
  };
  const filters: InvoiceFilters = {
    ...baseFilters,
    ...invoiceViewFilters(status),
  };
  const invoicesQ = useGetInvoicesQuery({ ...filters, page, pageSize });
  // Totals only (one row each) for the All / Paid / Failed tab counts.
  const allCount = useGetInvoicesQuery({ ...baseFilters, status: 'all', page: 1, pageSize: 1 }).data?.total;
  const paidCount = useGetInvoicesQuery({ ...baseFilters, status: 'paid', page: 1, pageSize: 1 }).data?.total;
  const failedCount = useGetInvoicesQuery({ ...baseFilters, status: 'failed', page: 1, pageSize: 1 }).data
    ?.total;

  const rows = useMemo(() => invoicesQ.data?.rows ?? [], [invoicesQ.data]);

  return (
    <>
      {/* Fills <main>'s real available height (AppShell.tsx) exactly, so the
          invoice/webhook row below gets whatever's actually left after the
          header/KPI row — no guessed viewport-relative rem subtraction that
          can drift and trigger <main>'s own outer scroll on top of each
          card's own internal one. */}
      <div className="flex h-full flex-col">
        <PageHeader
          title="Billing &amp; Stripe"
          description="Recurring billing, invoice history, refunds, and Stripe webhook health."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Billing & Payments' },
          ]}
          actions={
            <Button onClick={() => setPaymentLinkOpen(true)}>
              <Link2 className="h-4 w-4" />
              Create Payment Link
            </Button>
          }
        />

        <CreatePaymentLinkDialog open={paymentLinkOpen} onOpenChange={setPaymentLinkOpen} />

        <div className="mb-5 grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Monthly recurring revenue"
            loading={!kpis}
            value={kpis && formatCurrency(kpis.mrr, { compact: true })}
            changeLabel={kpis && `${formatPercent(kpis.mrrDelta)} vs last month`}
            changeDirection="up"
            icon={<CreditCard className="h-5 w-5" />}
          />
          <StatCard
            label="Payment success rate"
            loading={!kpis}
            value={kpis && formatPercent(kpis.paymentSuccessRate)}
            changeLabel="Last 30 days"
            changeDirection="up"
            icon={<CheckCircle2 className="h-5 w-5" />}
          />
          <StatCard
            label="Failed payments"
            loading={!kpis}
            value={kpis?.failedPaymentsCount.toString()}
            changeLabel="Dunning active"
            changeDirection={kpis && kpis.failedPaymentsCount > 0 ? 'down' : 'flat'}
            icon={<AlertTriangle className="h-5 w-5" />}
          />
          <StatCard
            label="Renewals due (7 days)"
            loading={!kpis}
            value={kpis?.upcomingRenewalsCount.toString()}
            changeLabel={
              kpis && `Total ${formatCurrency(kpis.upcomingRenewalsAmount, { compact: true })}`
            }
            changeDirection="flat"
            icon={<CalendarClock className="h-5 w-5" />}
          />
        </div>

        {/* Fills the leftover height only side by side (lg); stacked, each
            card keeps its own height and the page scrolls. */}
        <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-3">
          <div className="flex flex-col lg:col-span-2 lg:min-h-0">
            <Card className="flex min-h-[420px] flex-1 flex-col overflow-hidden">
              <div className="shrink-0 space-y-4 p-5 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
                      <FileText className="h-4 w-4 text-primary" aria-hidden />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold leading-tight">Invoice history</h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Review client invoices, payments and refunds.
                      </p>
                    </div>
                  </div>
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

                {/* One toolbar row: view, search, client, dates, Sync, Export —
                    it wraps only when the card is too narrow. */}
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
                  <div className="relative min-w-[140px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      type="search"
                      placeholder="Search invoices or clients"
                      value={search}
                      onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
                      className="h-9 w-full pl-8"
                      aria-label="Search invoices"
                    />
                  </div>
                  <InvoiceClientFilter value={clientId} onChange={resetToFirstPage(setClientId)} />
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
                  <SyncWithStripeButton target="invoices" />
                  <InvoiceExportButton filters={filters} />
                </div>
              </div>

              <InvoiceSelectionBar picked={picked} onClear={() => setPicked(new Set())} />

              <div className="min-h-0 flex-1 overflow-hidden border-t">
                <InvoicesTable
                  invoices={rows}
                  isLoading={invoicesQ.isLoading}
                  isError={invoicesQ.isError}
                  onRetry={invoicesQ.refetch}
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
              ) : (
                <DisabledPaginationFooter pageSize={pageSize} />
              )}
            </Card>
          </div>

          <WebhookStatusPanel limit={6} />
        </div>
      </div>
    </>
  );
}
