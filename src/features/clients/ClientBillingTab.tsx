import { ChevronRight, CreditCard, FileText, Info, Link2, Plus, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/EmptyState';
import {
  DEFAULT_PAGE_SIZE,
  DisabledPaginationFooter,
  PaginationFooter,
} from '@/components/PaginationFooter';
import { InvoiceStatusBadge } from '@/components/StatusBadge';
import { TableMessageRow } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useGetInvoicesQuery } from '@/features/billing/api';
import {
  buildActivity,
  filterByStatus,
  linkMatches,
  paymentLinkNumber,
  type ActivityRow,
  type ActivityStatusFilter,
  type ActivityType,
} from '@/features/billing/billingActivity';
import { formatPeriod, shortInvoiceNumber } from '@/features/billing/billingDisplay';
import { BillingRecordDialog } from '@/features/billing/BillingRecordDialog';
import { CreatePaymentLinkDialog } from '@/features/billing/CreatePaymentLinkDialog';
import { InvoiceDateRangeButton } from '@/features/billing/InvoiceHistoryControls';
import { InvoiceSelectionBar } from '@/features/billing/InvoiceSelectionBar';
import { AmountBreakdownTooltip } from '@/features/billing/InvoicesTable';
import { useGetClientPaymentLinksQuery } from '@/features/billing/paymentLinkApi';
import { formatMoney } from '@/features/billing/paymentLinkPreview';
import { paymentLinkInvoiceNote, paymentLinkKindLabel } from '@/features/billing/paymentLinkDisplay';
import { PaymentLinkStatusBadge } from '@/features/billing/PaymentLinkStatusBadge';
import { useInvoiceActions } from '@/features/billing/useInvoiceActions';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** As many of each as one read takes (the list endpoints' page limit). */
const FETCH_LIMIT = 100;

const TYPES: { value: ActivityType; label: string }[] = [
  { value: 'all', label: 'All activity' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'links', label: 'Payment links' },
];

const EMPTY_COPY: Record<ActivityType, { title: string; description: string }> = {
  all: {
    title: 'No billing activity yet',
    description: 'Invoices appear once Stripe bills the client; payment links once one is made.',
  },
  invoices: {
    title: 'No invoices yet',
    description: 'Invoices appear once Stripe bills the client.',
  },
  links: {
    title: 'No payment links yet',
    description: 'Links made for this client — Create payment link — show here.',
  },
};

const STATUSES: { value: ActivityStatusFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'paid', label: 'Paid' },
  { value: 'open', label: 'Open / active' },
  { value: 'failed', label: 'Failed' },
  { value: 'pending_ach', label: 'ACH processing' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'void', label: 'Void' },
  { value: 'expired', label: 'Expired' },
];

const MORE_STATUSES: { value: ActivityStatusFilter; label: string }[] = [
  { value: 'last_paid', label: 'Last paid' },
  { value: 'last_failed', label: 'Last failed' },
];

/**
 * Client page → Billing: the client's invoices and payment links in one
 * list — All activity / Invoices / Payment links, searched, by status and
 * dates; a paid link shows as its invoice ("Linked payment link · PL-n").
 * Invoices can be ticked (Send / Download several) and exported; View opens
 * a record with its actions. Reads up to 100 of each, newest first.
 */
export function ClientBillingTab({
  clientId,
  clientNumericId,
}: {
  /** The client's UUID — the invoices filter. */
  clientId: string;
  /** client_id — the payment links list. */
  clientNumericId: number;
}) {
  const [type, setType] = useState<ActivityType>('all');
  const [status, setStatus] = useState<ActivityStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [viewing, setViewing] = useState<ActivityRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const actions = useInvoiceActions();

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

  const invoicesQ = useGetInvoicesQuery(
    {
      clientId,
      status: 'all',
      search,
      ...(dateFrom && { dateFrom }),
      ...(dateTo && { dateTo }),
      page: 1,
      pageSize: FETCH_LIMIT,
    },
    { skip: clientId === '' },
  );
  const linksQ = useGetClientPaymentLinksQuery({
    clientId: clientNumericId,
    page: 1,
    pageSize: FETCH_LIMIT,
  });

  const views = useMemo(() => {
    const links = (linksQ.data?.rows ?? []).filter((link) =>
      linkMatches(link, { search, dateFrom, dateTo }),
    );
    const built = buildActivity(invoicesQ.data?.rows ?? [], links);
    return {
      all: filterByStatus(built.all, status),
      invoices: filterByStatus(built.invoices, status),
      links: filterByStatus(built.links, status),
    };
  }, [invoicesQ.data, linksQ.data, search, dateFrom, dateTo, status]);

  const rows = views[type];
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const isLoading = invoicesQ.isLoading || linksQ.isLoading || clientId === '';
  const isError = invoicesQ.isError || linksQ.isError;
  const moreInvoices = (invoicesQ.data?.total ?? 0) > FETCH_LIMIT;
  const moreLinks = (linksQ.data?.total ?? 0) > FETCH_LIMIT;

  // Invoices are downloaded from the Invoices view only: its Export, its
  // checkboxes (Send / Download several) and View's Download PDF.
  const invoiceView = type === 'invoices';
  // Invoice checkboxes (Send several — Download PDFs too in Invoices): All activity and Invoices.
  const selectable = type !== 'links';
  const pageInvoiceIds = selectable
    ? pageRows.flatMap((row) => (row.kind === 'invoice' ? [row.invoice.id] : []))
    : [];
  const pickedOnPage = pageInvoiceIds.filter((id) => picked.has(id)).length;
  // Always shown — a column of hidden checkboxes reads as the table being shifted right.
  const checkboxClass = 'h-4 w-4 rounded border-gray-300 align-middle accent-primary';
  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(picked);
    ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
    setPicked(next);
  };

  const columnCount = selectable ? 7 : 6;
  const header = (
    <TableHeader className="sticky top-0 z-10 bg-muted">
      <TableRow className="group">
        {/* The checkbox column only where invoices can be ticked (Invoices);
            elsewhere Record starts at the table's edge. Fixed widths keep the
            columns in the same place in every view. */}
        {selectable ? (
          <TableHead className="w-10 pl-4 pr-0">
            {pageInvoiceIds.length > 0 ? (
              <input
                type="checkbox"
                aria-label="Select the invoices on this page"
                className={checkboxClass}
                checked={pickedOnPage === pageInvoiceIds.length}
                ref={(el) => {
                  if (el) el.indeterminate = pickedOnPage > 0 && pickedOnPage < pageInvoiceIds.length;
                }}
                onChange={(e) => toggle(pageInvoiceIds, e.target.checked)}
              />
            ) : null}
          </TableHead>
        ) : null}
        <TableHead className={cn('w-[20%]', selectable ? 'pl-2' : 'pl-4')}>Record</TableHead>
        <TableHead>Description</TableHead>
        <TableHead className="w-[12%] pr-6 text-right">Amount</TableHead>
        <TableHead className="w-[13%]">Date</TableHead>
        <TableHead className="w-[12%]">Status</TableHead>
        <TableHead className="w-[10%] pr-4 text-right">Details</TableHead>
      </TableRow>
    </TableHeader>
  );

  let body;
  if (isLoading) {
    body = (
      <Table wrapperClassName="h-full scrollbar-hide" className="min-w-[860px] table-fixed">
        {header}
        <TableBody>
          {Array.from({ length: 4 }).map((_, i) => (
            <TableRow key={i} className="hover:bg-transparent">
              <TableCell colSpan={columnCount} className="py-3">
                <Skeleton className="h-8 w-full" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  } else if (isError || rows.length === 0) {
    // The column headers stay; the message is the body.
    body = (
      <Table wrapperClassName="h-full scrollbar-hide" className="h-full min-w-[860px] table-fixed">
        {header}
        <TableBody>
          <TableMessageRow colSpan={columnCount}>
            {isError ? (
              <EmptyState
                variant="inline"
                title="Couldn't load billing activity"
                description="Something went wrong fetching this client's invoices and payment links."
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      void invoicesQ.refetch();
                      void linksQ.refetch();
                    }}
                  >
                    Retry
                  </Button>
                }
              />
            ) : (
              <EmptyState
                variant="inline"
                title={filtered ? 'Nothing matches these filters' : EMPTY_COPY[type].title}
                description={
                  filtered
                    ? 'Try another status, search or date range — or Reset.'
                    : EMPTY_COPY[type].description
                }
              />
            )}
          </TableMessageRow>
        </TableBody>
      </Table>
    );
  } else {
    body = (
      <Table wrapperClassName="h-full scrollbar-hide" className="min-w-[860px] table-fixed">
        {header}
        <TableBody>
          {pageRows.map((row) => (
            <ActivityTableRow
              key={row.key}
              row={row}
              checkboxClass={checkboxClass}
              selectable={selectable}
              picked={row.kind === 'invoice' && picked.has(row.invoice.id)}
              onPick={(checked) => row.kind === 'invoice' && toggle([row.invoice.id], checked)}
              onView={() => setViewing(row)}
            />
          ))}
        </TableBody>
      </Table>
    );
  }

  return (
    <Card className="flex min-h-[420px] flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CreditCard className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <CardTitle>Billing activity</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Invoices and payment links in one place.
            </p>
          </div>
        </div>
        <Button type="button" className="h-9 gap-1.5" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden />
          Create payment link
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 px-5 py-3">
        <div role="tablist" aria-label="Billing records" className="flex flex-wrap gap-1">
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={type === t.value}
              onClick={() => resetToFirstPage(setType)(t.value)}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition',
                type === t.value
                  ? 'border-primary/30 bg-primary/10 text-primary'
                  : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {t.label}
              <span
                className={cn(
                  'rounded-full px-1.5 text-[11px] tabular-nums',
                  type === t.value ? 'bg-primary/15' : 'bg-muted',
                )}
              >
                {isLoading ? '…' : views[t.value].length}
              </span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              placeholder="Search billing activity"
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              className="h-9 w-full pl-8"
              aria-label="Search billing activity"
            />
          </div>
          <Select value={status} onValueChange={(v) => resetToFirstPage(setStatus)(v as ActivityStatusFilter)}>
            <SelectTrigger
              aria-label="Status"
              className={cn('h-9 w-auto min-w-[150px]', status !== 'all' && 'border-primary/40 text-primary')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel className="text-xs font-medium text-muted-foreground">
                  More views
                </SelectLabel>
                {MORE_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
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
      </div>

      {selectable ? (
        <InvoiceSelectionBar
          picked={picked}
          onClear={() => setPicked(new Set())}
          allowDownload={invoiceView}
        />
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden border-t">{body}</div>

      {!isLoading && !isError && rows.length > 0 ? (
        <>
          {/* Only for a client with more than one read holds. */}
          {moreInvoices || moreLinks ? (
            <div className="flex shrink-0 items-center gap-1.5 border-t px-5 py-2 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5" aria-hidden />
              Showing the newest {FETCH_LIMIT} {moreInvoices ? 'invoices' : 'payment links'} —
              narrow the dates to see older ones.
            </div>
          ) : null}
          <PaginationFooter
            page={currentPage}
            totalPages={totalPages}
            total={rows.length}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      ) : (
        <DisabledPaginationFooter pageSize={pageSize} />
      )}

      <BillingRecordDialog
        row={viewing}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
        actions={actions}
        allowDownload={invoiceView}
        onViewInvoice={(invoiceNumber) => {
          // The Invoices view, filtered to that invoice — where it's downloaded.
          setType('invoices');
          setStatus('all');
          setDateFrom('');
          setDateTo('');
          setSearch(invoiceNumber);
          setPage(1);
          setPicked(new Set());
        }}
      />
      {actions.refundDialog}
      <CreatePaymentLinkDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialClientId={clientNumericId}
      />
    </Card>
  );
}

function RecordIcon({ kind }: { kind: ActivityRow['kind'] }) {
  return kind === 'link' ? (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
      <Link2 className="h-4 w-4" aria-hidden />
    </span>
  ) : (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
      <FileText className="h-4 w-4" aria-hidden />
    </span>
  );
}

function LinkedChip({ link }: { link: { paymentLinkId: number } }) {
  return (
    <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
      <Link2 className="h-3 w-3" aria-hidden />
      Linked payment link · {paymentLinkNumber(link)}
    </span>
  );
}

function ActivityTableRow({
  row,
  checkboxClass,
  selectable,
  picked,
  onPick,
  onView,
}: {
  row: ActivityRow;
  checkboxClass: string;
  /** Invoice checkboxes — the Invoices view only. */
  selectable: boolean;
  picked: boolean;
  onPick: (checked: boolean) => void;
  onView: () => void;
}) {
  let record: string;
  let recordType: string;
  let title: string;
  let detail: ReactNode;
  let amount: ReactNode;
  let status: ReactNode;

  if (row.kind === 'invoice') {
    const inv = row.invoice;
    record = shortInvoiceNumber(inv.number) ?? inv.id.slice(0, 8);
    recordType = 'Invoice';
    title = inv.planName ?? 'Invoice';
    detail = row.link ? (
      <LinkedChip link={row.link} />
    ) : (
      <span className="text-xs text-muted-foreground">
        {formatPeriod(inv.periodStart, inv.periodEnd)}
      </span>
    );
    amount = (
      <>
        {formatCurrency(inv.amount)}
        <AmountBreakdownTooltip invoice={inv} />
        {inv.refund ? (
          <div className="text-[10px] font-medium uppercase tracking-wider text-violet-700">
            −{formatCurrency(inv.refund.amount)} refunded
          </div>
        ) : null}
      </>
    );
    status = <InvoiceStatusBadge status={inv.status} />;
  } else {
    const { link } = row;
    const money = link.amountDueCents !== null ? formatMoney(link.amountDueCents, link.currency) : '—';
    title = link.description;
    amount = money;
    if (row.kind === 'stripe_invoice') {
      record = link.invoice?.number ?? 'Stripe invoice';
      recordType = 'Invoice · Stripe';
      detail = <LinkedChip link={link} />;
      status = <InvoiceStatusBadge status={link.refund ? 'refunded' : 'paid'} />;
      if (link.refund) {
        amount = (
          <>
            {money}
            <div className="text-[10px] font-medium uppercase tracking-wider text-violet-700">
              −{formatMoney(link.refund.amountCents, link.currency)} refunded
            </div>
          </>
        );
      }
    } else {
      record = paymentLinkNumber(link);
      recordType = 'Payment link';
      detail = (
        <span className="text-xs text-muted-foreground">
          {paymentLinkKindLabel(link)} · {paymentLinkInvoiceNote(link)}
        </span>
      );
      status = <PaymentLinkStatusBadge status={link.status} />;
    }
  }

  return (
    <TableRow className="group" data-state={picked ? 'selected' : undefined}>
      {selectable ? (
        <TableCell className="w-10 pl-4 pr-0">
          {row.kind === 'invoice' ? (
            <input
              type="checkbox"
              aria-label={`Select ${record}`}
              className={checkboxClass}
              checked={picked}
              onChange={(e) => onPick(e.target.checked)}
            />
          ) : null}
        </TableCell>
      ) : null}
      <TableCell className={selectable ? 'pl-2' : 'pl-4'}>
        <div className="flex items-center gap-2.5">
          <RecordIcon kind={row.kind} />
          <div className="min-w-0">
            <div className="whitespace-nowrap font-semibold">{record}</div>
            <div className="text-xs text-muted-foreground">{recordType}</div>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <div className="truncate font-medium" title={title}>
          {title}
        </div>
        {detail}
      </TableCell>
      <TableCell className="whitespace-nowrap pr-6 text-right font-semibold tabular-nums">
        {amount}
      </TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground" title={formatDateTime(row.date)}>
        {formatDate(row.date, 'MMM d, yyyy')}
      </TableCell>
      <TableCell>{status}</TableCell>
      <TableCell className="pr-4 text-right">
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1" onClick={onView}>
          View
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </TableCell>
    </TableRow>
  );
}
