import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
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

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap gap-3">
            <Input
              placeholder="Search by company or contact…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-72"
            />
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
            <div className="ml-auto self-center text-xs text-muted-foreground">
              {pendingCount} pending · {rows.length} total
            </div>
          </div>

          {regsQ.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : (
            <div className="rounded-md border overflow-y-auto max-h-[calc(100vh-23rem)]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Product selected</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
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
                      <TableCell>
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
                      <TableCell>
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
                </TableBody>
              </Table>
            </div>
          )}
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
