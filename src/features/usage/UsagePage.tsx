import { RefreshCcw } from 'lucide-react';
import { useMemo } from 'react';

import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { useGetUsageRowsQuery } from '@/features/usage/api';
import { cn } from '@/lib/utils';
import type { UsageRow } from '@/types/domain';

function computePct(row: UsageRow): number | null {
  if (row.limit === 'unlimited' || row.used === null) return null;
  return Math.round((row.used / row.limit) * 100);
}

function usageStatus(pct: number | null): {
  label: string;
  variant: 'success' | 'warning' | 'destructive' | 'muted';
} {
  if (pct === null) return { label: 'Unlimited', variant: 'muted' };
  if (pct >= 100) return { label: 'At limit', variant: 'destructive' };
  if (pct >= 80) return { label: 'Alert', variant: 'warning' };
  return { label: 'Normal', variant: 'success' };
}

export default function UsagePage() {
  const { data, isLoading, isError, refetch } = useGetUsageRowsQuery();
  const rows = useMemo(() => data ?? [], [data]);

  const stats = useMemo(() => {
    const withPct = rows.map((r) => ({ row: r, pct: computePct(r) }));
    return {
      total: rows.length,
      aboveEighty: withPct.filter((r) => r.pct !== null && r.pct >= 80).length,
      atLimit: withPct.filter((r) => r.pct !== null && r.pct >= 100).length,
      unlimited: withPct.filter((r) => r.pct === null).length,
    };
  }, [rows]);

  return (
    // Header and KPI tiles stay put; the table and the cards below scroll
    // (fills <main>'s height, same layout as DashboardPage/SettingsPage).
    <div className="flex h-full flex-col">
      <PageHeader
        title="Usage & entitlements"
        description="Consolidated consumption vs plan-defined limits. ATS is the source of usage events; BM aggregates."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Usage & Entitlements' },
        ]}
        actions={
          <Button variant="outline" onClick={() => refetch()}>
            <RefreshCcw className="h-4 w-4" />
            Sync usage
          </Button>
        }
      />

      <div className="grid shrink-0 grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Metered rows" value={stats.total.toString()} />
        <StatCard
          label="Above 80%"
          value={stats.aboveEighty.toString()}
          changeLabel="Ops alert"
          changeDirection="warning"
        />
        <StatCard
          label="At limit"
          value={stats.atLimit.toString()}
          changeLabel="Overage policy applies"
          changeDirection="down"
        />
        <StatCard
          label="Unlimited plans"
          value={stats.unlimited.toString()}
          changeLabel="Not metered"
          changeDirection="flat"
        />
      </div>

      <div className="-mx-1 mt-5 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      <Card className="flex h-[calc(var(--vh)*100-30rem)] min-h-[420px] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            minWidthPx={820}
            header={
              <TableRow>
                <TableHead className="w-[22%]">Client</TableHead>
                <TableHead className="w-[22%]">Product</TableHead>
                <TableHead className="w-[9%] text-right">Used</TableHead>
                <TableHead className="w-[13%] text-right">Limit</TableHead>
                <TableHead className="w-[22%]">Usage</TableHead>
                <TableHead className="w-[12%] text-center">Status</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={rows.length === 0}
            isError={isError}
            errorState={<TableError entity="usage" onRetry={refetch} />}
            emptyState={<TableEmpty entity="usage rows" onRetry={refetch} />}
          >
            {rows.map((row) => {
              const pct = computePct(row);
              const status = usageStatus(pct);
              return (
                <TableRow key={`${row.clientId}-${row.productId}`}>
                  <TableCell className="font-medium">{row.clientName}</TableCell>
                  <TableCell>{row.productName}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.used ?? <EmptyValue />}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.limit === 'unlimited'
                      ? 'Unlimited'
                      : row.limit.toLocaleString('en-IN')}
                  </TableCell>
                  <TableCell>
                    {pct === null ? (
                      <span className="text-xs text-muted-foreground">
                        Not metered
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Progress
                          value={pct}
                          indicatorClassName={cn(
                            pct >= 100
                              ? 'bg-destructive'
                              : pct >= 80
                                ? 'bg-amber-500'
                                : 'bg-primary',
                          )}
                        />
                        <span className="w-10 text-right text-xs font-semibold tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Alert thresholds</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span>80% of limit</span>
              <span className="text-muted-foreground">
                Notify BM Ops (internal email)
              </span>
            </div>
            <div className="flex justify-between">
              <span>100% of limit</span>
              <span className="text-muted-foreground">
                Per-product overage policy
              </span>
            </div>
            <div className="flex justify-between">
              <span>Subscription expiring in 7 days</span>
              <span className="text-muted-foreground">
                Notify client + Renewal
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Data flow</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            ATS pushes usage events to the BM backend (event-driven or periodic
            sync). BM aggregates and this dashboard reads the aggregate. The
            frontend never calls ATS directly.
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}
