import { Pencil, Plus, UserCheck, UserX } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { StaffStatusBadge } from '@/components/StatusBadge';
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { selectSession } from '@/features/auth/authSlice';
import {
  useGetStaffQuery,
  useSetStaffStatusMutation,
} from '@/features/staff/api';
import { StaffFormDialog } from '@/features/staff/StaffFormDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { StaffDepartment, StaffStatus, StaffUser } from '@/types/domain';

type StatusFilter = StaffStatus | 'all';
type DeptFilter = StaffDepartment | 'all';

const DEPARTMENTS: StaffDepartment[] = [
  'Sales',
  'Finance',
  'Operations',
  'Product',
  'IT',
  'HR',
];

export default function StaffPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [department, setDepartment] = useState<DeptFilter>('all');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);

  const { data: staffData, isLoading: staffIsLoading, isError: staffIsError, refetch: staffRefetch } = useGetStaffQuery({ status, department, search });
  const [setStatusMutation] = useSetStaffStatusMutation();

  const rows = useMemo(() => staffData ?? [], [staffData]);

  const handleAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const handleEdit = (staff: StaffUser) => {
    setEditing(staff);
    setDialogOpen(true);
  };

  const handleSuspend = async (staff: StaffUser) => {
    try {
      await setStatusMutation({
        id: staff.id,
        status: 'suspended',
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      // No local success toast — staff.suspended is now a real-time
      // notification event (realtime-notifications.spec.md catalog-wiring
      // revision); the global toast from useNotificationSocket already
      // confirms this, app-wide, without a second one stacking on top.
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not suspend staff member.',
        }),
      );
    }
  };

  const handleReactivate = async (staff: StaffUser) => {
    try {
      await setStatusMutation({
        id: staff.id,
        status: 'active',
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${staff.fullName} reactivated.`,
        }),
      );
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not reactivate staff member.',
        }),
      );
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0">
        <PageHeader
          title="Internal Staff"
          description="Manage Ancile BM users and their access. Sign-in is delegated to Microsoft Entra ID via SSO."
          breadcrumbs={[
            { label: 'Dashboard', href: '/' },
            { label: 'Internal Staff' },
          ]}
          actions={
            <Button onClick={handleAdd}>
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              Add Internal Staff
            </Button>
          }
        />
      </div>

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by name, email or department…',
              width: 'w-[260px]',
            }}
            filters={
              <>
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
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-48">
                  <Select
                    value={department}
                    onValueChange={(v) => setDepartment(v as DeptFilter)}
                  >
                    <SelectTrigger aria-label="Filter by department">
                      <SelectValue placeholder="All departments" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All departments</SelectItem>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
            count={`${rows.length} staff member${rows.length === 1 ? '' : 's'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Staff member</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead className="text-center">Azure AD</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            }
            isLoading={staffIsLoading}
            isEmpty={rows.length === 0}
            isError={staffIsError}
            errorState={<TableError entity="staff members" onRetry={staffRefetch} />}
            emptyState={<TableEmpty entity="staff members" filtered={search.trim() !== '' || status !== 'all' || department !== 'all'} onRetry={staffRefetch} />}
          >
            {rows.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <div className="font-medium">{s.fullName}</div>
                  <div className="text-xs text-muted-foreground">
                    {s.email}
                  </div>
                </TableCell>
                <TableCell className="text-sm">{s.department}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {s.roles.map((role) => (
                      <Badge key={role} variant="info">
                        {role}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    variant={
                      s.azureAd === 'verified'
                        ? 'success'
                        : s.azureAd === 'pending'
                          ? 'warning'
                          : 'muted'
                    }
                  >
                    {s.azureAd === 'not_linked'
                      ? 'Not linked'
                      : s.azureAd}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <StaffStatusBadge status={s.status} />
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {s.lastLoginAt
                    ? formatDate(s.lastLoginAt, 'dd MMM · HH:mm')
                    : '—'}
                </TableCell>
                <TableCell className="text-right">
                  <TooltipProvider delayDuration={300}>
                    <div className="flex items-center justify-end gap-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => handleEdit(s)}
                          >
                            <Pencil className="h-5 w-5" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>
                      {s.status === 'suspended' ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => handleReactivate(s)}
                            >
                              <UserCheck className="h-5 w-5" />
                              <span className="sr-only">Reactivate</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Reactivate</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => handleSuspend(s)}
                            >
                              <UserX className="h-5 w-5" />
                              <span className="sr-only">Suspend</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Suspend</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TooltipProvider>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

      <StaffFormDialog
        staff={editing}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
}
