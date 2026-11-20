import { useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { DirectionBadge } from '@/components/DirectionBadge';
import { EmptyValue } from '@/components/EmptyValue';
import { HttpStatusBadge } from '@/components/HttpStatusBadge';
import { PaginationFooter } from '@/components/PaginationFooter';
import { SourceBadge } from '@/components/SourceBadge';
import { SourceFilterSelect } from '@/components/SourceFilterSelect';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import { useGetApiErrorLogsQuery } from '@/features/api-error-log/api';
import { useGetApiIntegrationLogsQuery } from '@/features/api-integration-log/api';
import { useGetAuditLogQuery } from '@/features/audit/api';
import { SYNC_LOG_SOURCES, type ChangeSource } from '@/lib/changeSource';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

type LogKind = 'audit' | 'sync' | 'error';

const KINDS: { value: LogKind; label: string; page: string }[] = [
  { value: 'audit', label: 'Audit log', page: '/audit' },
  { value: 'sync', label: 'Sync log', page: '/api-integration-log' },
  { value: 'error', label: 'Error log', page: '/api-error-log' },
];

const PAGE_SIZE = 20;

/**
 * A client's own logs: the audit, sync and error log rows about this client
 * (its subscriptions, its users, its onboarding, ATS Funnl / external calls
 * and SQS messages for it), each with where it came from.
 */
export function ClientLogsTab({ clientNumericId }: { clientNumericId: number }) {
  const [kind, setKind] = useState<LogKind>('audit');
  const [source, setSource] = useState<ChangeSource | 'all'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  const select = (next: LogKind) => {
    setKind(next);
    setSource('all');
    setPage(1);
  };
  const current = KINDS.find((k) => k.value === kind) ?? KINDS[0];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle>Logs</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border p-0.5" role="tablist" aria-label="Log type">
            {KINDS.map((k) => (
              <button
                key={k.value}
                type="button"
                role="tab"
                aria-selected={kind === k.value}
                onClick={() => select(k.value)}
                className={cn(
                  'rounded px-3 py-1 text-sm',
                  kind === k.value
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          <SourceFilterSelect
            value={source}
            onChange={(value) => {
              setSource(value);
              setPage(1);
            }}
            {...(kind === 'sync' && { sources: SYNC_LOG_SOURCES })}
          />
          <Button variant="outline" size="sm" asChild>
            <Link to={current.page}>Open {current.label}</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {kind === 'audit' ? (
          <AuditRows
            clientId={clientNumericId}
            source={source}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        ) : kind === 'sync' ? (
          <SyncRows
            clientId={clientNumericId}
            source={source}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        ) : (
          <ErrorRows
            clientId={clientNumericId}
            source={source}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        )}
      </CardContent>
    </Card>
  );
}

interface RowsProps {
  clientId: number;
  source: ChangeSource | 'all';
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

function When({ at }: { at: string }) {
  return (
    <TableCell className="whitespace-nowrap text-muted-foreground">
      <div className="text-[13px]">{formatDate(at)}</div>
      <div className="text-[11px]">{formatDate(at, 'hh:mm a')}</div>
    </TableCell>
  );
}

function Footer({
  data,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  data: { page: number; totalPages: number; total: number; rows: unknown[] } | undefined;
} & Pick<RowsProps, 'pageSize' | 'onPageChange' | 'onPageSizeChange'>) {
  if (!data || data.rows.length === 0) return null;
  return (
    <PaginationFooter
      page={data.page}
      totalPages={data.totalPages}
      total={data.total}
      onPageChange={onPageChange}
      pageSize={pageSize}
      onPageSizeChange={(size) => {
        onPageSizeChange(size);
        onPageChange(1);
      }}
    />
  );
}

function AuditRows({ clientId, source, page, pageSize, onPageChange, onPageSizeChange }: RowsProps) {
  const q = useGetAuditLogQuery({ clientId, source, page, pageSize });
  const rows = q.data?.rows ?? [];
  return (
    <>
      <DataTable
        className="table-fixed"
        header={
          <TableRow>
            <TableHead className="w-[16%]">Date / Time</TableHead>
            <TableHead className="w-[18%]">Action</TableHead>
            <TableHead className="w-[12%]">Source</TableHead>
            <TableHead className="w-[38%]">Summary</TableHead>
            <TableHead className="w-[16%]">Author</TableHead>
          </TableRow>
        }
        isLoading={q.isLoading}
        isError={q.isError}
        errorState={<TableError entity="audit log entries" onRetry={q.refetch} />}
        isEmpty={rows.length === 0}
        emptyState={<TableEmpty entity="audit log entries" filtered={source !== 'all'} />}
      >
        {rows.map((entry) => (
          <TableRow key={entry.id}>
            <When at={entry.occurredAt} />
            <TableCell>
              <div className="text-[13px] font-medium">{entry.actionLabel ?? entry.action}</div>
              <div className="text-[11px] capitalize text-muted-foreground">{entry.entity}</div>
            </TableCell>
            <TableCell>
              <SourceBadge source={entry.source} />
            </TableCell>
            <TableCell className="text-[13px]">{entry.summary}</TableCell>
            <TableCell className="truncate text-[13px]" title={entry.actor}>
              {entry.actor}
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
      <Footer data={q.data} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />
    </>
  );
}

function SyncRows({ clientId, source, page, pageSize, onPageChange, onPageSizeChange }: RowsProps) {
  const q = useGetApiIntegrationLogsQuery({ clientId, source, page, pageSize });
  const rows = q.data?.rows ?? [];
  return (
    <>
      <DataTable
        className="table-fixed"
        header={
          <TableRow>
            <TableHead className="w-[16%]">Date / Time</TableHead>
            <TableHead className="w-[11%]">Sync Type</TableHead>
            <TableHead className="w-[11%]">Source</TableHead>
            <TableHead className="w-[30%]">Call</TableHead>
            <TableHead className="w-[10%]">Status</TableHead>
            <TableHead className="w-[22%]">Error / Success</TableHead>
          </TableRow>
        }
        isLoading={q.isLoading}
        isError={q.isError}
        errorState={<TableError entity="sync log entries" onRetry={q.refetch} />}
        isEmpty={rows.length === 0}
        emptyState={<TableEmpty entity="sync log entries" filtered={source !== 'all'} />}
      >
        {rows.map((entry) => (
          <TableRow key={entry.id}>
            <When at={entry.occurredAt} />
            <TableCell>
              <DirectionBadge direction={entry.direction} />
            </TableCell>
            <TableCell>
              <SourceBadge source={entry.source} />
              {entry.author ? (
                <div className="mt-1 truncate text-[11px] text-muted-foreground" title={entry.author}>
                  {entry.author}
                </div>
              ) : null}
            </TableCell>
            <TableCell>
              <div className="truncate text-[13px]" title={entry.url}>
                <span className="font-medium">{entry.method}</span> {entry.url}
              </div>
            </TableCell>
            <TableCell>
              {entry.statusCode !== null ? <HttpStatusBadge statusCode={entry.statusCode} /> : <EmptyValue />}
            </TableCell>
            <TableCell className="truncate text-[13px]" title={entry.errorMessage ?? undefined}>
              {entry.errorMessage ?? (entry.statusCode !== null && entry.statusCode < 400 ? 'Success' : <EmptyValue />)}
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
      <Footer data={q.data} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />
    </>
  );
}

function ErrorRows({ clientId, source, page, pageSize, onPageChange, onPageSizeChange }: RowsProps) {
  const q = useGetApiErrorLogsQuery({ clientId, source, page, pageSize });
  const rows = q.data?.rows ?? [];
  return (
    <>
      <DataTable
        className="table-fixed"
        header={
          <TableRow>
            <TableHead className="w-[16%]">Date / Time</TableHead>
            <TableHead className="w-[11%]">Source</TableHead>
            <TableHead className="w-[31%]">Call</TableHead>
            <TableHead className="w-[10%]">Status</TableHead>
            <TableHead className="w-[32%]">Error</TableHead>
          </TableRow>
        }
        isLoading={q.isLoading}
        isError={q.isError}
        errorState={<TableError entity="error log entries" onRetry={q.refetch} />}
        isEmpty={rows.length === 0}
        emptyState={<TableEmpty entity="error log entries" filtered={source !== 'all'} />}
      >
        {rows.map((entry) => (
          <TableRow key={entry.id}>
            <When at={entry.occurredAt} />
            <TableCell>
              <SourceBadge source={entry.source} />
              {entry.author ? (
                <div className="mt-1 truncate text-[11px] text-muted-foreground" title={entry.author}>
                  {entry.author}
                </div>
              ) : null}
            </TableCell>
            <TableCell>
              <div className="truncate text-[13px]" title={entry.path}>
                <span className="font-medium">{entry.method}</span> {entry.path}
              </div>
            </TableCell>
            <TableCell>
              <HttpStatusBadge statusCode={entry.statusCode} />
            </TableCell>
            <TableCell className="text-[13px]">
              <div className="font-medium">{entry.errorCode}</div>
              <div className="truncate text-muted-foreground" title={entry.message}>
                {entry.message}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
      <Footer data={q.data} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />
    </>
  );
}
