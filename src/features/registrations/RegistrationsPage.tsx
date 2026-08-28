import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { useGetRegistrationRequestsQuery } from '@/features/registrations/api';
import { ReviewRegistrationDialog } from '@/features/registrations/ReviewRegistrationDialog';
import { formatCurrency, formatDate } from '@/lib/format';
import type { RegistrationRequest, RegistrationStatus } from '@/types/domain';

type StatusFilter = RegistrationStatus | 'all';

export default function RegistrationsPage() {
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [reviewing, setReviewing] = useState<RegistrationRequest | null>(null);

  const regsQ = useGetRegistrationRequestsQuery({ status, search });
  const { isError, refetch } = regsQ;

  const rows = useMemo(() => regsQ.data ?? [], [regsQ.data]);
  const pendingCount = useMemo(
    () => rows.filter((r) => r.status === 'pending').length,
    [rows],
  );

  return (
    <>
      <PageHeader
        title="Registration Requests"
        description="Review and approve self-service client registrations before activation. Every submission has completed the onboarding form and paid via Stripe."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Registration Requests' },
        ]}
      />

      {pendingCount > 0 ? (
        <div className="mb-4 flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <strong>{pendingCount} registrations pending review.</strong> Clients
            have paid via Stripe and completed onboarding forms. Turnaround
            target is 1 business day.
          </div>
        </div>
      ) : null}

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by company or contact…',
              width: 'w-[280px]',
            }}
            filters={
              <div className="w-40">
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as StatusFilter)}
                >
                  <SelectTrigger aria-label="Filter by status">
                    <SelectValue placeholder="All status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All status</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            }
            count={`${pendingCount} pending · ${rows.length} total`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Product selected</TableHead>
                <TableHead className="text-center">Payment</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            }
            isLoading={regsQ.isLoading}
            isEmpty={rows.length === 0}
            isError={isError}
            errorState={<TableError entity="registrations" onRetry={refetch} />}
            emptyState={<TableEmpty entity="registrations" filtered={search !== '' || status !== 'all'} onRetry={refetch} />}
          >
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  {r.companyName}
                </TableCell>
                <TableCell>
                  <div className="text-sm">{r.contactName}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.contactEmail}
                  </div>
                </TableCell>
                <TableCell className="text-sm">
                  {r.productSelected}
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    variant={
                      r.paymentStatus === 'paid'
                        ? 'success'
                        : r.paymentStatus === 'failed'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {r.paymentStatus === 'paid'
                      ? `Paid ${formatCurrency(r.amount)}`
                      : r.paymentStatus}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {formatDate(r.submittedAt, 'dd MMM · HH:mm')}
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    variant={
                      r.status === 'pending'
                        ? 'warning'
                        : r.status === 'approved'
                          ? 'success'
                          : 'destructive'
                    }
                  >
                    {r.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button size="sm" onClick={() => setReviewing(r)}>
                    {r.status === 'pending' ? 'Review' : 'View'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

      <ReviewRegistrationDialog
        request={reviewing}
        open={reviewing !== null}
        onOpenChange={(open) => {
          if (!open) setReviewing(null);
        }}
      />
    </>
  );
}
