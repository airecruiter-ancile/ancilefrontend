import { Eye, EllipsisVertical, Pencil, ShieldCheck, ShieldMinus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { ACTIVE_INACTIVE_OPTIONS, optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { CountLink } from '@/components/CountLink';
import { CompanyStatusBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import {
  useGetCompaniesQuery,
  useRenameCompanyMutation,
  useUpdateCompanyStatusMutation,
} from '@/features/clients/directoryApi';
import { toastPushed } from '@/features/ui/toastSlice';
import type { CompanyRow, CompanyStatus } from '@/types/domain';
import { clientsPath, clientUsersPath } from '@/features/clientUsers/filterLink';

export default function ClientsListPage() {
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  // A filter change is a real server-side re-query now — always land back on
  // page 1 so the new filter's own first page shows, not whatever page
  // number the previous filter happened to be on.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const { data, isLoading, isError, refetch } = useGetCompaniesQuery({
    search,
    status: statusFilter as CompanyStatus | 'all',
    sort: sortParam,
    page,
    pageSize,
  });
  const [updateStatus, { isLoading: isUpdatingStatus }] = useUpdateCompanyStatusMutation();

  const [renameCompany, { isLoading: isRenaming }] = useRenameCompanyMutation();
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [newName, setNewName] = useState('');

  const openEdit = (company: CompanyRow) => {
    setEditing(company);
    setNewName(company.companyName);
  };

  const handleRename = async () => {
    const name = newName.trim();
    if (editing === null || name === '' || name === editing.companyName) {
      setEditing(null);
      return;
    }
    try {
      await renameCompany({ id: editing.id, companyName: name }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Company renamed to ${name}.` }));
      setEditing(null);
    } catch (err) {
      const status = (err as { status?: number }).status;
      dispatch(
        toastPushed({
          variant: 'destructive',
          message:
            status === 409 ? 'A company with this name already exists.' : 'Could not rename company.',
        }),
      );
    }
  };

  const handleToggleStatus = async (company: CompanyRow) => {
    const nextStatus = company.status === 'active' ? 'inactive' : 'active';
    try {
      await updateStatus({ id: company.id, status: nextStatus }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${company.companyName} ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`,
        }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not update company status.' }));
    }
  };

  const rows = useMemo<CompanyRow[]>(() => data?.rows ?? [], [data]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[32%]">Company name</TableHead>
      <TableHead className="w-[12%]">Code</TableHead>
      <TableHead className="w-[8%] text-right">No of clients</TableHead>
      <TableHead className="w-[9%] text-right">No of client users</TableHead>
      <TableHead className="w-[9%] text-center">Status</TableHead>
      {auditHeads('w-[11%]', { createdBy: false })}
      <TableHead className="w-[8%] text-right">Actions</TableHead>
    </TableRow>
  );

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', statusFilter, ACTIVE_INACTIVE_OPTIONS, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Companies"
        description="All companies in the directory and their account status"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Companies' },
        ]}
      />

      {/* Filter card */}
      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by company name',
              width: 'w-[280px]',
            }}
            filters={
              <OptionsFilterSelect
                value={statusFilter}
                onChange={resetToFirstPage(setStatusFilter)}
                options={ACTIVE_INACTIVE_OPTIONS}
                allLabel="All Status"
                ariaLabel="Status"
                className="w-[140px]"
              />
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Company directory"
          count={data?.total}
          noun="company"
          plural="companies"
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
            minWidthPx={1000}
            className="table-fixed"
            header={tableHeader}
            isLoading={isLoading}
            isError={isError}
            errorState={<TableError entity="companies" onRetry={refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="companies" filtered={search.length > 0} onRetry={refetch} />}
          >
            {rows.map((c) => (
              <TableRow key={c.id}>
                {/* Company name */}
                <TableCell className="font-semibold">{c.companyName}</TableCell>

                {/* Code */}
                <TableCell className="truncate font-mono text-xs text-muted-foreground" title={c.companyCode}>{c.companyCode}</TableCell>

                {/* No of clients / client users — open those lists filtered to
                    this company; 0 has nothing to show, so no link. */}
                <TableCell className="text-right tabular-nums">
                  <CountLink
                    count={c.clientCount}
                    to={clientsPath(c.id)}
                    label={`${c.clientCount} ${c.clientCount === 1 ? 'client' : 'clients'} of ${c.companyName}`}
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <CountLink
                    count={c.clientUserCount}
                    to={clientUsersPath({ companyId: c.companyId, companyName: c.companyName })}
                    label={`${c.clientUserCount} client ${c.clientUserCount === 1 ? 'user' : 'users'} of ${c.companyName}`}
                  />
                </TableCell>

                {/* Status */}
                <TableCell className="text-center">
                  <CompanyStatusBadge status={c.status} />
                </TableCell>

                {auditCells(c, { createdBy: false })}

                {/* Actions */}
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`${c.companyName} actions`}
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link to={`/companies/${c.id}`}>
                          <Eye className="h-4 w-4" />
                          View
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openEdit(c)}>
                        <Pencil className="h-4 w-4" />
                        Edit name
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className={
                          c.status === 'active'
                            ? 'text-red-600 focus:bg-red-50 focus:text-red-700'
                            : 'text-green-600 focus:bg-green-50 focus:text-green-700'
                        }
                        disabled={isUpdatingStatus}
                        onClick={() => handleToggleStatus(c)}
                      >
                        {c.status === 'active' ? (
                          <ShieldMinus className="h-4 w-4" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" />
                        )}
                        {c.status === 'active' ? 'Deactivate' : 'Activate'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!isLoading && !isError && data && rows.length > 0 ? (
          <PaginationFooter
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit company name</DialogTitle>
          </DialogHeader>
          <Input
            value={newName}
            maxLength={255}
            autoFocus
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleRename()}
            aria-label="Company name"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={isRenaming}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleRename()}
              disabled={isRenaming || newName.trim() === '' || newName.trim() === editing?.companyName}
            >
              {isRenaming ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
