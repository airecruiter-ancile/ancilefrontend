import { Eye } from 'lucide-react';
import { useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { DirectionBadge } from '@/components/DirectionBadge';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE,
  API_INTEGRATION_LOG_PAGE_SIZE_OPTIONS,
  useGetApiIntegrationLogByIdQuery,
  useGetApiIntegrationLogsQuery,
  type ApiIntegrationLogEntry,
  type ApiLogDirectionFilter,
} from '@/features/api-integration-log/api';
import { formatDate } from '@/lib/format';

const DIRECTION_OPTIONS: { value: ApiLogDirectionFilter; label: string }[] = [
  { value: 'all', label: 'All directions' },
  { value: 'INCOMING', label: 'Incoming' },
  { value: 'OUTGOING', label: 'Outgoing' },
];

export default function ApiIntegrationLogPage() {
  const [direction, setDirection] = useState<ApiLogDirectionFilter>('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(API_INTEGRATION_LOG_DEFAULT_PAGE_SIZE);
  const [detailRowId, setDetailRowId] = useState<string | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const filters = {
    direction,
    search,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    page,
    pageSize,
  };
  const logQ = useGetApiIntegrationLogsQuery(filters);

  const rows = logQ.data?.rows ?? [];
  const totalPages = logQ.data?.totalPages ?? 1;
  const total = logQ.data?.total ?? 0;

  const hasActiveFilters =
    Boolean(search) || direction !== 'all' || Boolean(fromDate) || Boolean(toDate);

  return (
    <>
      <PageHeader
        title="Sync log"
        description="Full request/response bodies for two integration boundaries: incoming calls to the external-admin onboarding API, and outgoing Business Suite sync calls."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Sync Log' },
        ]}
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search URL, error message…',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <Select
                  value={direction}
                  onValueChange={resetToFirstPage((v: string) => setDirection(v as ApiLogDirectionFilter))}
                >
                  <SelectTrigger className="w-[170px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DIRECTION_OPTIONS.map((opt) => (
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
                      setDirection('all');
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
                <TableHead className="w-[14%]">Date / Time</TableHead>
                <TableHead className="w-[10%]">Sync Type</TableHead>
                <TableHead className="w-[7%]">Method</TableHead>
                <TableHead className="w-[26%]">URL</TableHead>
                <TableHead className="w-[8%]">Status</TableHead>
                <TableHead className="w-[7%]">Attempt</TableHead>
                <TableHead className="w-[18%]">Error / Success</TableHead>
                <TableHead className="w-[10%] text-right">View</TableHead>
              </TableRow>
            }
            isLoading={logQ.isLoading}
            isError={logQ.isError}
            errorState={<TableError entity="API integration log" onRetry={() => logQ.refetch()} />}
            isEmpty={rows.length === 0}
            emptyState={
              <TableEmpty entity="API integration log entries" filtered={Boolean(hasActiveFilters)} />
            }
            wrapperClassName="h-full"
            hideScrollbar={false}
          >
            {rows.map((entry) => (
              <ApiIntegrationLogTableRow
                key={entry.id}
                entry={entry}
                onViewDetail={() => setDetailRowId(entry.id)}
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
            pageSizeOptions={API_INTEGRATION_LOG_PAGE_SIZE_OPTIONS}
          />
        ) : null}
      </Card>

      <ApiIntegrationLogDetailDialog
        id={detailRowId}
        onOpenChange={(open) => {
          if (!open) setDetailRowId(null);
        }}
      />
    </>
  );
}

function ApiIntegrationLogTableRow({
  entry,
  onViewDetail,
}: {
  entry: ApiIntegrationLogEntry;
  onViewDetail: () => void;
}) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <div className="text-[13px]">{formatDate(entry.occurredAt)}</div>
        <div className="text-[11px]">{formatDate(entry.occurredAt, 'hh:mm a')}</div>
      </TableCell>
      <TableCell>
        <DirectionBadge direction={entry.direction} />
      </TableCell>
      <TableCell className="text-[13px] font-medium">{entry.method}</TableCell>
      <TableCell className="max-w-[300px]">
        <div className="truncate text-[13px]" title={entry.url}>
          {entry.url}
        </div>
      </TableCell>
      <TableCell>
        {entry.statusCode !== null ? <HttpStatusBadge statusCode={entry.statusCode} /> : <EmptyValue />}
      </TableCell>
      <TableCell className="text-[13px]">
        {entry.attemptNumber ?? <EmptyValue />}
      </TableCell>
      <TableCell className="max-w-[220px]">
        {entry.errorCode ?? entry.errorMessage ? (
          <div
            className="truncate text-[12px] font-medium text-destructive"
            title={entry.errorMessage ?? undefined}
          >
            {entry.errorCode ?? entry.errorMessage}
          </div>
        ) : entry.statusCode !== null && entry.statusCode < 400 ? (
          <div className="truncate text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
            Success
          </div>
        ) : (
          <EmptyValue />
        )}
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onViewDetail}
          aria-label="View integration log details"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function ApiIntegrationLogDetailDialog({
  id,
  onOpenChange,
}: {
  id: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const detailQ = useGetApiIntegrationLogByIdQuery(id ?? '', { skip: id === null });

  return (
    <Dialog open={id !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sync log entry</DialogTitle>
        </DialogHeader>
        {detailQ.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : detailQ.data ? (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto">
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                Request body
              </h3>
              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-[12px]">
                {JSON.stringify(detailQ.data.requestBody, null, 2)}
              </pre>
            </div>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                Response body
              </h3>
              <pre className="overflow-x-auto rounded-md bg-muted p-3 text-[12px]">
                {detailQ.data.responseBody !== null
                  ? JSON.stringify(detailQ.data.responseBody, null, 2)
                  : '—'}
              </pre>
            </div>
          </div>
        ) : (
          <p className="text-sm text-destructive">Could not load this entry.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
