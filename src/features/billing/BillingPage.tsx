
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Link2,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { StatCard } from '@/components/StatCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

import {
  useGetBillingKpisQuery,
  useGetInvoicesQuery,
} from '@/features/billing/api';
import { CreatePaymentLinkDialog } from '@/features/billing/CreatePaymentLinkDialog';
import { InvoicesTable } from '@/features/billing/InvoicesTable';
import { WebhookStatusPanel } from '@/features/billing/WebhookStatusPanel';
import { formatCurrency, formatPercent } from '@/lib/format';
import type { InvoiceStatus } from '@/types/domain';

const STATUS_TABS: { value: InvoiceStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'pending_ach', label: 'ACH processing' },
];

export default function BillingPage() {
  const kpisQ = useGetBillingKpisQuery();
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [paymentLinkOpen, setPaymentLinkOpen] = useState(false);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const invoicesQ = useGetInvoicesQuery({ status, search, page, pageSize });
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
          {kpisQ.isLoading || !kpisQ.data ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))
          ) : (
            <>
              <StatCard
                label="Monthly recurring revenue"
                value={formatCurrency(kpisQ.data.mrr, { compact: true })}
                changeLabel={`${formatPercent(kpisQ.data.mrrDelta)} vs last month`}
                changeDirection="up"
                icon={<CreditCard className="h-5 w-5" />}
              />
              <StatCard
                label="Payment success rate"
                value={formatPercent(kpisQ.data.paymentSuccessRate)}
                changeLabel="Last 30 days"
                changeDirection="up"
                icon={<CheckCircle2 className="h-5 w-5" />}
              />
              <StatCard
                label="Failed payments"
                value={kpisQ.data.failedPaymentsCount.toString()}
                changeLabel="Dunning active"
                changeDirection={
                  kpisQ.data.failedPaymentsCount > 0 ? 'down' : 'flat'
                }
                icon={<AlertTriangle className="h-5 w-5" />}
              />
              <StatCard
                label="Renewals due (7 days)"
                value={kpisQ.data.upcomingRenewalsCount.toString()}
                changeLabel={`Total ${formatCurrency(
                  kpisQ.data.upcomingRenewalsAmount,
                  { compact: true },
                )}`}
                changeDirection="flat"
                icon={<CalendarClock className="h-5 w-5" />}
              />
            </>
          )}
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="flex min-h-0 flex-col lg:col-span-2">
            <Card className="flex min-h-0 flex-1 flex-col">
              <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-3">
                <CardTitle>Invoice history</CardTitle>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      type="search"
                      placeholder="Search invoice or customer"
                      value={search}
                      onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
                      className="h-9 w-[220px] pl-8"
                      aria-label="Search invoices"
                    />
                  </div>
                  <Select
                    value={status}
                    onValueChange={resetToFirstPage((v: string) => setStatus(v as InvoiceStatus | 'all'))}
                  >
                    <SelectTrigger className="w-[140px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_TABS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
                <InvoicesTable
                  invoices={rows}
                  isLoading={invoicesQ.isLoading}
                  isError={invoicesQ.isError}
                  onRetry={invoicesQ.refetch}
                />
              </CardContent>
              {!invoicesQ.isLoading && !invoicesQ.isError && invoicesQ.data && rows.length > 0 ? (
                <PaginationFooter
                  page={invoicesQ.data.page}
                  totalPages={invoicesQ.data.totalPages}
                  total={invoicesQ.data.total}
                  onPageChange={setPage}
                  pageSize={pageSize}
                  onPageSizeChange={resetToFirstPage(setPageSize)}
                />
              ) : null}
            </Card>
          </div>

          <WebhookStatusPanel limit={6} />
        </div>
      </div>
    </>
  );
}
