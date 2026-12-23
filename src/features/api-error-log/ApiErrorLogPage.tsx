import { Eye } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import {
  ACTIVE_FILTER_CLASS,
  dateRangeChip,
  optionChip,
  textChip,
  type AppliedFilter,
} from '@/lib/appliedFilters';
import { CHANGE_SOURCE_LABEL } from '@/lib/changeSource';
import { cn } from '@/lib/utils';
import { type ListSort, LOG_SORTS, SortSelect } from '@/components/SortSelect';
import { SourceBadge } from '@/components/SourceBadge';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import type { ChangeSource } from '@/lib/changeSource';
import { HttpStatusBadge } from '@/components/HttpStatusBadge';
import { LOG_DETAIL_DIALOG_CLASS, LogPayloadSection } from '@/components/LogPayloadSection';
import { PageHeader } from '@/components/PageHeader';
import { DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  API_ERROR_LOG_DEFAULT_PAGE_SIZE,
  API_ERROR_LOG_PAGE_SIZE_OPTIONS,
  useGetApiErrorLogDetailQuery,
  useGetApiErrorLogsQuery,
  type ApiErrorLogEntry,
  type StatusClassFilter,
} from '@/features/api-error-log/api';
import { formatDate, formatDateTime, formatTime, isTimeShown } from '@/lib/format';

const STATUS_CLASS_OPTIONS: { value: StatusClassFilter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: '4xx', label: '4xx (client errors)' },
  { value: '5xx', label: '5xx (server errors)' },
];

const METHOD_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'All methods' },
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
  // Failures outside an API call: background jobs, SQS messages, Stripe webhooks, payments.
  { value: 'JOB', label: 'Background job' },
  { value: 'SQS', label: 'SQS message' },
  { value: 'STRIPE', label: 'Stripe webhook' },
  { value: 'PAYMENT', label: 'Payment' },
];

export default function ApiErrorLogPage() {
  const [statusClass, setStatusClass] = useState<StatusClassFilter>('all');
  const [method, setMethod] = useState('all');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(API_ERROR_LOG_DEFAULT_PAGE_SIZE);
  const [detailEntry, setDetailEntry] = useState<ApiErrorLogEntry | null>(null);
  // `?id=` — the "Open in Error Log" link in error alert emails opens that entry.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedId = searchParams.get('id');
  const linkedQ = useGetApiErrorLogDetailQuery(linkedId ?? '', {
    skip: linkedId === null || !/^\d+$/.test(linkedId),
  });
  const shownEntry = detailEntry ?? (linkedId !== null ? (linkedQ.data ?? null) : null);

  // Any filter (or page size) change re-queries page 1 — a stale page 3 for
  // an old filter set / page size would otherwise silently show "no
  // results" or the wrong rows. Same pattern as AuditLogPage.tsx.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const filters = {
    statusClass,
    method,
    source,
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    sort: sortParam,
    page,
    pageSize,
  };
  // Refreshed every 20 s, like the Subscriptions list, so new entries show up on their own.
  const logQ = useGetApiErrorLogsQuery(filters, { pollingInterval: 20000 });

  const rows = logQ.data?.rows ?? [];
  const totalPages = logQ.data?.totalPages ?? 1;
  const total = logQ.data?.total ?? 0;

  const hasActiveFilters =
    Boolean(search) ||
    statusClass !== 'all' ||
    method !== 'all' ||
    source !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', statusClass, STATUS_CLASS_OPTIONS, () =>
      resetToFirstPage(setStatusClass)('all'),
    ),
    ...optionChip('method', 'Method', method, METHOD_OPTIONS, () => resetToFirstPage(setMethod)('all')),
    ...(source !== 'all'
      ? [
          {
            key: 'source',
            label: 'Source',
            value: CHANGE_SOURCE_LABEL[source],
            onClear: () => resetToFirstPage(setSource)('all'),
          },
        ]
      : []),
    ...dateRangeChip(fromDate, toDate, () => {
      setFromDate('');
      setToDate('');
      setPage(1);
    }),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusClass('all');
    setMethod('all');
    setSource('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Error log"
        description="Every API request that returned an error (4xx or 5xx), persisted server-side for operational visibility."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Error Log' },
        ]}
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by path, message or user',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={statusClass}
                  onChange={resetToFirstPage(setStatusClass)}
                  options={STATUS_CLASS_OPTIONS.filter((o) => o.value !== 'all')}
                  allLabel="All statuses"
                  ariaLabel="Status"
                  className="w-[190px]"
                />

                <OptionsFilterSelect
                  value={method}
                  onChange={resetToFirstPage(setMethod)}
                  options={METHOD_OPTIONS.filter((o) => o.value !== 'all')}
                  allLabel="All methods"
                  ariaLabel="Method"
                  className="w-[140px]"
                />

                <SourceFilterSelect value={source} onChange={resetToFirstPage(setSource)} />

                <div className="flex max-w-full items-center gap-1">
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => resetToFirstPage(setFromDate)(e.target.value)}
                    className={cn('h-9 w-[150px] min-w-0', fromDate && ACTIVE_FILTER_CLASS)}
                    aria-label="From date"
                  />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => resetToFirstPage(setToDate)(e.target.value)}
                    className={cn('h-9 w-[150px] min-w-0', toDate && ACTIVE_FILTER_CLASS)}
                    aria-label="To date"
                  />
                </div>

              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Error entries"
          count={logQ.data?.total}
          noun="entry"
          plural="entries"
          sort={
            <SortSelect
              value={sort}
              onChange={resetToFirstPage(setSort)}
              options={LOG_SORTS}
            />
          }
        />
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[14%]">Date / Time</TableHead>
                <TableHead className="w-[9%] text-center">Method</TableHead>
                <TableHead className="w-[21%]">Path</TableHead>
                <TableHead className="w-[8%] text-center">Status</TableHead>
                <TableHead className="w-[16%]">Error Code</TableHead>
                <TableHead className="w-[10%]">Source</TableHead>
                <TableHead className="w-[13%]">Author</TableHead>
                <TableHead className="w-[9%] text-right">View</TableHead>
              </TableRow>
            }
            isLoading={logQ.isLoading}
            isError={logQ.isError}
            errorState={<TableError entity="API error log" onRetry={() => logQ.refetch()} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="API error log entries" filtered={Boolean(hasActiveFilters)} />}
            wrapperClassName="h-full"
            hideScrollbar={false}
          >
            {rows.map((entry) => (
              <ApiErrorLogTableRow
                key={entry.id}
                entry={entry}
                onViewDetail={() => setDetailEntry(entry)}
              />
            ))}
          </DataTable>
        </CardContent>
        {!logQ.isLoading && !logQ.isError && rows.length > 0 ? (
          <PaginationFooter
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
            pageSizeOptions={API_ERROR_LOG_PAGE_SIZE_OPTIONS}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <ApiErrorLogDetailDialog
        entry={shownEntry}
        onOpenChange={(open) => {
          if (open) return;
          setDetailEntry(null);
          if (linkedId !== null) {
            setSearchParams(
              (params) => {
                params.delete('id');
                return params;
              },
              { replace: true },
            );
          }
        }}
      />
    </div>
  );
}

function ApiErrorLogTableRow({
  entry,
  onViewDetail,
}: {
  entry: ApiErrorLogEntry;
  onViewDetail: () => void;
}) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt)}</div>
        {isTimeShown() && <div className="text-[11px]">{formatTime(entry.occurredAt)}</div>}
      </TableCell>
      <TableCell className="text-center text-[13px] font-medium">{entry.method}</TableCell>
      <TableCell className="max-w-[260px]">
        {/* A long path wraps onto a second line (ids break anywhere) instead of being cut off. */}
        <div className="line-clamp-2 break-all text-[13px]" title={entry.path}>
          {entry.path}
        </div>
      </TableCell>
      <TableCell className="text-center">
        <HttpStatusBadge statusCode={entry.statusCode} />
      </TableCell>
      <TableCell className="max-w-[220px]">
        <div
          className="truncate text-[12px] font-medium text-destructive"
          title={entry.message}
        >
          {entry.errorCode}
        </div>
      </TableCell>
      <TableCell>
        <SourceBadge source={entry.source} />
      </TableCell>
      <TableCell className="text-[13px]" title={entry.authorEmail}>
        {entry.author ?? <EmptyValue />}
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onViewDetail}
          aria-label="View error details"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function ApiErrorLogDetailDialog({
  entry,
  onOpenChange,
}: {
  entry: ApiErrorLogEntry | null;
  onOpenChange: (open: boolean) => void;
}) {
  // The list row has the summary; the full request/response context is
  // fetched on open (it's too heavy to load for every row).
  const detailQ = useGetApiErrorLogDetailQuery(entry?.id ?? '', { skip: entry === null });
  const detail = detailQ.data;

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      {/* Fixed height whatever the entry holds — a 404 with no payload and a
          500 with a long stack open at the same size; the body scrolls. */}
      <DialogContent className={LOG_DETAIL_DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>Error log entry</DialogTitle>
        </DialogHeader>
        {entry ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <DetailRow
                label="Date / Time"
                value={formatDateTime(entry.occurredAt)}
              />
              <DetailRow label="Status" value={<HttpStatusBadge statusCode={entry.statusCode} />} />
              <DetailRow label="Method" value={entry.method} />
              <DetailRow label="Error code" value={entry.errorCode} mono />
              <div className="sm:col-span-2">
                <DetailRow label="Path" value={entry.path} mono />
              </div>
              <div className="sm:col-span-2">
                <DetailRow label="Message" value={entry.message} />
              </div>
              <DetailRow
                label="Author"
                value={
                  entry.author && entry.authorEmail && entry.authorEmail !== entry.author
                    ? `${entry.author} (${entry.authorEmail})`
                    : (entry.author ?? '—')
                }
              />
              <DetailRow label="IP" value={entry.ip ?? '—'} mono />
              <div className="sm:col-span-2">
                <DetailRow label="Request ID" value={entry.requestId ?? '—'} mono />
              </div>
            </dl>

            {detailQ.isLoading ? (
              <Skeleton className="h-40" />
            ) : detailQ.isError || !detail ? (
              <p className="text-sm text-destructive">Could not load the request/response details.</p>
            ) : (
              <>
                {detail.errorDetail && detail.errorDetail !== entry.message ? (
                  <LogPayloadSection title="Actual error" value={detail.errorDetail} tone="error" />
                ) : null}
                <LogPayloadSection title="Request body" value={detail.requestBody} />
                <LogPayloadSection title="Query parameters" value={detail.requestQuery} />
                <LogPayloadSection title="Response sent" value={detail.responseBody} />
                <LogPayloadSection title="Request headers" value={detail.requestHeaders} />
                {detail.stack ? <LogPayloadSection title="Stack trace" value={detail.stack} tone="error" /> : null}
                <p className="text-[11px] text-muted-foreground">
                  Passwords, tokens, API keys and card data are removed before anything is stored; very long values
                  (such as signature images) are shortened.
                </p>
              </>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}


function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className={`text-right ${mono ? 'font-mono text-[12px]' : ''}`}>{value}</dd>
    </div>
  );
}
