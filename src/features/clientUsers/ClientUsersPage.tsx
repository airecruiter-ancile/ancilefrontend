import {
  ChevronDown,
  EllipsisVertical,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldMinus,
  Star,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { CompanySearchInput, type CompanyOption } from '@/components/CompanySearchInput';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { ClientUserStatusBadge, RecordSourceBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { AddClientUserDialog } from '@/features/clients/AddClientUserDialog';
import {
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsDropdownQuery,
} from '@/features/clients/directoryApi';
import {
  useDeactivateClientUserMutation,
  useGetClientUsersQuery,
  useReactivateClientUserMutation,
} from '@/features/clientUsers/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { useDebounce } from '@/lib/useDebounce';
import type { ClientUserPerson, ClientUserStatus } from '@/types/domain';

/** One status per person: inactive only when every mapping is inactive. */
function personStatus(u: ClientUserPerson): ClientUserStatus {
  if (u.assignments.every((a) => a.status === 'inactive')) return 'inactive';
  if (u.assignments.some((a) => a.status === 'active')) return 'active';
  return 'invited';
}

export default function ClientUsersPage() {
  const dispatch = useAppDispatch();

  const [status, setStatus] = useState<ClientUserStatus | 'all'>('all');
  const [company, setCompany] = useState<CompanyOption | null>(null);
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<ClientUserPerson | null>(null);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  // The list re-queries on the debounced term, not on every keystroke.
  const debouncedSearch = useDebounce(search, 350);
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const usersQ = useGetClientUsersQuery({
    status,
    search: debouncedSearch,
    clientIds,
    companyId: company?.companyId,
    sort: sortParam,
    page,
    pageSize,
  });
  const { data: allCompanies = [] } = useGetCompaniesDropdownQuery();

  // Company drives the Client dropdown: clients are only selectable (and only
  // listed) once a company is chosen, and only that company's clients show.
  // Uses the real, unpaginated `clients/dropdown` endpoint (2026-09-22),
  // scoped server-side by the selected company — real Client ids (the same
  // id space the `clientId` list filter matches on, unlike the
  // onboarding-request ids `useGetClientsQuery` returns), not a padded
  // `pageSize: 100` fetch-everything-then-filter-client-side.
  const companyUuid = company ? allCompanies.find((c) => c.companyId === company.companyId)?.id : undefined;
  const { data: companyClients = [] } = useGetDirectoryClientsDropdownQuery(
    { companyId: companyUuid },
    { skip: !companyUuid },
  );
  const searchCompanies = (query: string): { data: CompanyOption[]; isFetching: boolean } => {
    const q = query.trim().toLowerCase();
    return {
      data:
        q === ''
          ? allCompanies.slice(0, 10)
          : allCompanies.filter((c) => c.companyName.toLowerCase().includes(q)).slice(0, 10),
      isFetching: false,
    };
  };
  const handleCompanyChange = (next: CompanyOption | null) => {
    setCompany(next);
    setClientIds([]);
    setPage(1);
  };

  const [deactivateUser, { isLoading: deactivating }] = useDeactivateClientUserMutation();
  const [reactivateUser, { isLoading: reactivating }] = useReactivateClientUserMutation();

  const rows = useMemo(() => usersQ.data?.rows ?? [], [usersQ.data]);

  // Status is per PERSON — deactivate/reactivate apply to every client the
  // person is mapped to (the API takes the person id).
  const handleDeactivate = async (person: ClientUserPerson) => {
    try {
      await deactivateUser({ id: person.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${person.fullName} deactivated on all clients.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not deactivate user.' }));
    }
  };

  const handleReactivate = async (person: ClientUserPerson) => {
    try {
      await reactivateUser({ id: person.id }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${person.fullName} reactivated on all clients.` }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not reactivate user.' }));
    }
  };

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[15%]">User</TableHead>
      <TableHead className="w-[11%]">Client</TableHead>
      <TableHead className="w-[11%]">Company</TableHead>
      <TableHead className="w-[8%]">Role</TableHead>
      <TableHead className="w-[9%] text-center">Status</TableHead>
      <TableHead className="w-[12%]">Source</TableHead>
      {auditHeads('w-[9%]')}
      <TableHead className="w-[7%] text-right">Actions</TableHead>
    </TableRow>
  );

  return (
    <>
      {/* Mounted only while open: its own queries would otherwise fire on page load. */}
      {(addUserOpen || editingPerson !== null) && (
        <AddClientUserDialog
          defaultClientId=""
          open
          onOpenChange={(open) => {
            if (!open) {
              setAddUserOpen(false);
              setEditingPerson(null);
            }
          }}
          editingPerson={editingPerson}
        />
      )}

      <PageHeader
        title="Client Users"
        description="All client users across all clients"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Client Users' },
        ]}
        actions={
          <Button onClick={() => setAddUserOpen(true)}>
            <Plus className="h-4 w-4" />
            Add User
          </Button>
        }
      />

      {/* Filter card */}
      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            sort={
              <SortSelect
                value={sort}
                onChange={resetToFirstPage(setSort)}
                options={NAMED_LIST_SORTS}
              />
            }
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by name, email, client or company',
              width: 'w-[340px]',
            }}
            filters={
              <>
                <Select
                  value={status}
                  onValueChange={resetToFirstPage((v: string) => setStatus(v as ClientUserStatus | 'all'))}
                >
                  <SelectTrigger className="w-[150px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>

                <div className="flex w-[240px] items-center gap-1">
                  <div className="flex-1">
                    <CompanySearchInput
                      value={company}
                      onChange={handleCompanyChange}
                      useSearch={searchCompanies}
                      placeholder="All companies"
                    />
                  </div>
                  {company && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0"
                      onClick={() => handleCompanyChange(null)}
                    >
                      <X className="h-4 w-4" />
                      <span className="sr-only">Clear company</span>
                    </Button>
                  )}
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild disabled={!company}>
                    <Button variant="outline" className="h-9 w-[240px] justify-between font-normal">
                      <span className="truncate">
                        {!company
                          ? 'Select a company first'
                          : clientIds.length === 0
                            ? 'All Clients'
                            : (() => {
                                const first = companyClients.find((c) => c.id === clientIds[0])?.clientName;
                                return clientIds.length === 1
                                  ? (first ?? '1 client')
                                  : `${first ?? 'Clients'} +${clientIds.length - 1}`;
                              })()}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 w-[240px] overflow-y-auto">
                    <DropdownMenuCheckboxItem
                      checked={companyClients.length > 0 && clientIds.length === companyClients.length}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(checked) =>
                        resetToFirstPage(setClientIds)(checked ? companyClients.map((c) => c.id) : [])
                      }
                    >
                      Select all
                    </DropdownMenuCheckboxItem>
                    {companyClients.map((c) => (
                      <DropdownMenuCheckboxItem
                        key={c.id}
                        checked={clientIds.includes(c.id)}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(checked) =>
                          resetToFirstPage(setClientIds)(
                            checked ? [...clientIds, c.id] : clientIds.filter((id) => id !== c.id),
                          )
                        }
                      >
                        {c.clientName}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
            count={`${usersQ.data?.total ?? rows.length} ${(usersQ.data?.total ?? rows.length) === 1 ? 'user' : 'users'}`}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex h-[calc(100vh-20rem)] min-h-[420px] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            stickyActions
            minWidthPx={1300}
            className="table-fixed"
            header={tableHeader}
            isLoading={usersQ.isLoading}
            isError={usersQ.isError}
            errorState={<TableError entity="users" onRetry={usersQ.refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="users" filtered={search.length > 0 || status !== 'all' || clientIds.length > 0 || company !== null} onRetry={usersQ.refetch} />}
          >
            {/* One row per person; only Client lists one line per client
                (Company is shown once — one company per person). */}
            {rows.map((u) => (
              <TableRow key={u.id}>
                {/* User */}
                <TableCell>
                  {/* min-w-0 + overflow-wrap:anywhere: a long unbroken name
                      (e.g. an email address used as the name) wraps inside
                      the cell instead of running under the Primary badge
                      and into the Client column; the email itself stays on
                      one line, truncated, with the full address on hover. */}
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]">
                      {u.fullName}
                    </span>
                    {u.assignments.some((a) => a.isPrimary) && (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-flex shrink-0 cursor-default items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
                              Primary
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Primary contact on at least one client</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted-foreground" title={u.email}>
                    {u.email}
                  </div>
                </TableCell>

                {/* Client */}
                <TableCell className="text-[13px]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 truncate" title={u.assignments[0]?.clientName}>
                      {u.assignments[0]?.clientName ?? <EmptyValue />}
                    </span>
                    {u.assignments.length > 1 && (
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="shrink-0 cursor-default rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                              +{u.assignments.length - 1}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="space-y-0.5">
                            {u.assignments.map((a) => (
                              <div key={a.assignmentId}>{a.clientName}</div>
                            ))}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                </TableCell>

                {/* Company — a person is only ever mapped to clients within
                    one company, so show it once, not once per client. */}
                <TableCell className="text-[13px] [overflow-wrap:anywhere]">
                  {[...new Set(u.assignments.map((a) => a.companyName))].join(', ')}
                </TableCell>

                {/* Role — usually one across their clients; each distinct one otherwise. */}
                <TableCell className="text-[13px]">
                  {u.assignments.length > 0 ? (
                    [...new Set(u.assignments.map((a) => a.roleName))].join(', ')
                  ) : (
                    <EmptyValue />
                  )}
                </TableCell>

                {/* Status — per person (across all their clients), not per client */}
                <TableCell className="text-center">
                  <ClientUserStatusBadge status={personStatus(u)} />
                </TableCell>

                {/* Source — where the person came from */}
                <TableCell>
                  <RecordSourceBadge source={u.source} />
                </TableCell>

                {auditCells(u)}

                {/* Actions — all person-level */}
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`${u.fullName} actions`}
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditingPerson(u)}>
                        <Pencil className="h-4 w-4" />
                        Edit
                      </DropdownMenuItem>
                      {personStatus(u) === 'inactive' ? (
                        <DropdownMenuItem
                          className="text-green-600 focus:bg-green-50 focus:text-green-700"
                          disabled={reactivating}
                          onClick={() => handleReactivate(u)}
                        >
                          <ShieldCheck className="h-4 w-4" />
                          Reactivate on all clients
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem
                          className="text-red-600 focus:bg-red-50 focus:text-red-700"
                          disabled={deactivating}
                          onClick={() => handleDeactivate(u)}
                        >
                          <ShieldMinus className="h-4 w-4" />
                          Deactivate
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!usersQ.isLoading && !usersQ.isError && usersQ.data && rows.length > 0 ? (
          <PaginationFooter
            page={usersQ.data.page}
            totalPages={usersQ.data.totalPages}
            total={usersQ.data.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : null}
      </Card>
    </>
  );
}
