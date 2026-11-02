import { Check, Copy, Eye } from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { HttpStatusBadge } from '@/components/HttpStatusBadge';
import { PageHeader } from '@/components/PageHeader';
import { PaginationFooter } from '@/components/PaginationFooter';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  API_ERROR_LOG_DEFAULT_PAGE_SIZE,
  API_ERROR_LOG_PAGE_SIZE_OPTIONS,
  useGetApiErrorLogDetailQuery,
  useGetApiErrorLogsQuery,
  type ApiErrorLogEntry,
  type StatusClassFilter,
} from '@/features/api-error-log/api';
import { formatDate } from '@/lib/format';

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
];

export default function ApiErrorLogPage() {
  const [statusClass, setStatusClass] = useState<StatusClassFilter>('all');
  const [method, setMethod] = useState('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(API_ERROR_LOG_DEFAULT_PAGE_SIZE);
  const [detailEntry, setDetailEntry] = useState<ApiErrorLogEntry | null>(null);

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
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    page,
    pageSize,
  };
  const logQ = useGetApiErrorLogsQuery(filters);

  const rows = logQ.data?.rows ?? [];
  const totalPages = logQ.data?.totalPages ?? 1;
  const total = logQ.data?.total ?? 0;

  const hasActiveFilters =
    Boolean(search) || statusClass !== 'all' || method !== 'all' || Boolean(fromDate) || Boolean(toDate);

  return (
    <>
      <PageHeader
        title="Error log"
        description="Every API request that returned an error (4xx or 5xx), persisted server-side for operational visibility."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Error Log' },
        ]}
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search path, message, user…',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <Select
                  value={statusClass}
                  onValueChange={resetToFirstPage((v: string) => setStatusClass(v as StatusClassFilter))}
                >
                  <SelectTrigger className="w-[190px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_CLASS_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={method} onValueChange={resetToFirstPage(setMethod)}>
                  <SelectTrigger className="w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {METHOD_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="flex items-center gap-1">
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => resetToFirstPage(setFromDate)(e.target.value)}
                    className="h-9 w-[150px]"
                    aria-label="From date"
                  />
                  <span className="text-xs text-muted-foreground">→</span>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => resetToFirstPage(setToDate)(e.target.value)}
                    className="h-9 w-[150px]"
                    aria-label="To date"
                  />
                </div>

                {hasActiveFilters ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setStatusClass('all');
                      setMethod('all');
                      setFromDate('');
                      setToDate('');
                      setPage(1);
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
              </>
            }
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[16%]">Date / Time</TableHead>
                <TableHead className="w-[8%]">Method</TableHead>
                <TableHead className="w-[26%]">Path</TableHead>
                <TableHead className="w-[9%]">Status</TableHead>
                <TableHead className="w-[18%]">Error Code</TableHead>
                <TableHead className="w-[14%]">User</TableHead>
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
        ) : null}
      </Card>

      <ApiErrorLogDetailDialog
        entry={detailEntry}
        onOpenChange={(open) => {
          if (!open) setDetailEntry(null);
        }}
      />
    </>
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
        <div className="text-[11px]">{formatDate(entry.occurredAt, 'hh:mm a')}</div>
      </TableCell>
      <TableCell className="text-[13px] font-medium">{entry.method}</TableCell>
      <TableCell className="max-w-[260px]">
        <div className="truncate text-[13px]" title={entry.path}>
          {entry.path}
        </div>
      </TableCell>
      <TableCell>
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
      <TableCell className="text-[13px]">
        {entry.userEmail ?? <EmptyValue />}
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
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Error log entry</DialogTitle>
        </DialogHeader>
        {entry ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <DetailRow
                label="Date / Time"
                value={`${formatDate(entry.occurredAt)} ${formatDate(entry.occurredAt, 'hh:mm a')}`}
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
              <DetailRow label="User" value={entry.userEmail ?? '—'} />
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
                  <PayloadSection title="Actual error" value={detail.errorDetail} tone="error" />
                ) : null}
                <PayloadSection title="Request body" value={detail.requestBody} />
                <PayloadSection title="Query parameters" value={detail.requestQuery} />
                <PayloadSection title="Response sent" value={detail.responseBody} />
                <PayloadSection title="Request headers" value={detail.requestHeaders} />
                {detail.stack ? <PayloadSection title="Stack trace" value={detail.stack} tone="error" /> : null}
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

function PayloadSection({
  title,
  value,
  tone = 'default',
}: {
  title: string;
  value: unknown;
  tone?: 'default' | 'error';
}) {
  const [copied, setCopied] = useState(false);
  const empty = value === null || value === undefined || value === '';
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);

  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase text-muted-foreground">{title}</h4>
        {!empty ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        ) : null}
      </div>
      {empty ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <pre
          className={`max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md border p-3 font-mono text-[11px] leading-relaxed ${
            tone === 'error' ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'bg-muted/40'
          }`}
        >
          {text}
        </pre>
      )}
    </section>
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
