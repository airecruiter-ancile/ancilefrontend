import { Plus, SquarePen, UserCheck, UserX } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { StaffStatusBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { formatDateTime } from '@/lib/format';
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

const STAFF_STATUS_OPTIONS: { value: StaffStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

const DEPARTMENT_OPTIONS = DEPARTMENTS.map((d) => ({ value: d, label: d }));

export default function StaffPage() {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [department, setDepartment] = useState<DeptFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('oldest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'oldest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const { data: staffData, isLoading: staffIsLoading, isError: staffIsError, refetch: staffRefetch } = useGetStaffQuery({ status, department, search, sort: sortParam, page, pageSize });
  const [setStatusMutation] = useSetStaffStatusMutation();

  const rows = useMemo(() => staffData?.rows ?? [], [staffData]);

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

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', status, STAFF_STATUS_OPTIONS, () => resetToFirstPage(setStatus)('all')),
    ...optionChip('department', 'Department', department, DEPARTMENT_OPTIONS, () =>
      resetToFirstPage(setDepartment)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setDepartment('all');
    setPage(1);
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
              <Plus className="h-4 w-4" aria-hidden />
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
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by name, email or role',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={status}
                  onChange={resetToFirstPage(setStatus)}
                  options={STAFF_STATUS_OPTIONS}
                  allLabel="All status"
                  ariaLabel="Filter by status"
                  className="w-40"
                />
                <OptionsFilterSelect
                  value={department}
                  onChange={resetToFirstPage(setDepartment)}
                  options={DEPARTMENT_OPTIONS}
                  allLabel="All departments"
                  ariaLabel="Filter by department"
                  className="w-48"
                />
              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Staff directory"
          count={staffData?.total}
          noun="staff member"
          sort={
            <SortSelect
              value={sort}
              onChange={resetToFirstPage(setSort)}
              options={NAMED_LIST_SORTS}
            />
          }
        />
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            stickyActions
            minWidthPx={1240}
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[26%]">Staff member</TableHead>
                <TableHead className="w-[9%]">Department</TableHead>
                <TableHead className="w-[13%]">Roles</TableHead>
                <TableHead className="w-[9%] text-center">Azure AD</TableHead>
                <TableHead className="w-[8%] text-center">Status</TableHead>
                <TableHead className="w-[10%]">Last login</TableHead>
                {auditHeads('w-[9%]', { createdBy: false })}
                <TableHead className="w-[7%] text-right">Actions</TableHead>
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
                  <div className="truncate font-medium" title={s.fullName}>{s.fullName}</div>
                  <div className="truncate text-xs text-muted-foreground" title={s.email}>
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
                    {s.azureAdLabel}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <StaffStatusBadge status={s.status} />
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {s.lastLoginAt
                    ? formatDateTime(s.lastLoginAt, { short: true })
                    : <EmptyValue />}
                </TableCell>
                {auditCells(s, { createdBy: false })}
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
                            <SquarePen className="h-5 w-5" />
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
        {!staffIsLoading && !staffIsError && staffData && rows.length > 0 ? (
          <PaginationFooter
            page={staffData.page}
            totalPages={staffData.totalPages}
            total={staffData.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <StaffFormDialog
        staff={editing}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </div>
  );
}
