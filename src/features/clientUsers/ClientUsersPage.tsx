import {
  EllipsisVertical,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldMinus,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import type { CompanyOption } from '@/components/CompanySearchInput';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { ClientUserStatusBadge, RecordSourceBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
  useGetClientUserFilterOptionsQuery,
  useGetClientUsersQuery,
  useReactivateClientUserMutation,
} from '@/features/clientUsers/api';
import { readClientUsersFilters } from '@/features/clientUsers/filterLink';
import { NamesWithMore } from '@/features/clientUsers/NamesWithMore';
import { toastPushed } from '@/features/ui/toastSlice';
import { useDebounce } from '@/lib/useDebounce';
import type { ClientUserPerson, ClientUserStatus, RecordSource } from '@/types/domain';

/** One status per person: inactive only when every mapping is inactive. */
function personStatus(u: ClientUserPerson): ClientUserStatus {
  if (u.assignments.every((a) => a.status === 'inactive')) return 'inactive';
  if (u.assignments.some((a) => a.status === 'active')) return 'active';
  return 'invited';
}

export default function ClientUsersPage() {
  const dispatch = useAppDispatch();

  // A link from the Clients list's Users count (filterLink.ts) starts the
  // list on that client's company and client. The address is left as it is:
  // changing it remounts this page, which would drop the filters again.
  const [searchParams] = useSearchParams();
  const [linked] = useState(() => readClientUsersFilters(searchParams));

  // 'all' or a GET client-users/filter-options value (ACTIVE, INVITED, …).
  const [status, setStatus] = useState<string>('all');
  const [roleId, setRoleId] = useState<string>('all');
  const [source, setSource] = useState<RecordSource | 'all'>('all');
  const { data: filterOptions } = useGetClientUserFilterOptionsQuery();
  const [company, setCompany] = useState<CompanyOption | null>(linked.company);
  const [clientIds, setClientIds] = useState<string[]>(linked.clientIds);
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
    status: status === 'all' ? 'all' : (status.toLowerCase() as ClientUserStatus),
    roleId: roleId === 'all' ? undefined : Number(roleId),
    source: source === 'all' ? undefined : source,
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

  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => setSearch('')),
    ...optionChip('status', 'Status', status, filterOptions?.statuses, () => resetToFirstPage(setStatus)('all')),
    ...(company
      ? [
          {
            key: 'company',
            label: 'Company',
            value:
              allCompanies.find((c) => c.companyId === company.companyId)?.companyName ??
              company.companyName,
            onClear: () => handleCompanyChange(null),
          },
        ]
      : []),
    ...optionChip(
      'client',
      'Client',
      clientIds[0] ?? 'all',
      companyClients.map((c) => ({ value: c.id, label: c.clientName })),
      () => resetToFirstPage(setClientIds)([]),
    ),
    ...optionChip(
      'role',
      'Role',
      roleId,
      filterOptions?.roles.map((r) => ({ value: String(r.id), label: r.name })),
      () => resetToFirstPage(setRoleId)('all'),
    ),
    ...optionChip('source', 'Source', source, filterOptions?.sources, () => resetToFirstPage(setSource)('all')),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setCompany(null);
    setClientIds([]);
    setRoleId('all');
    setSource('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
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
      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by user, client or company',
              width: 'w-[340px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={status}
                  onChange={resetToFirstPage(setStatus)}
                  options={filterOptions?.statuses}
                  allLabel="All Status"
                  ariaLabel="Status"
                  className="w-[140px]"
                />
                <OptionsFilterSelect
                  value={company ? String(company.companyId) : 'all'}
                  onChange={(v) => {
                    const picked = allCompanies.find((c) => String(c.companyId) === v);
                    handleCompanyChange(
                      picked ? { companyId: picked.companyId, companyName: picked.companyName } : null,
                    );
                  }}
                  options={allCompanies.map((c) => ({ value: String(c.companyId), label: c.companyName }))}
                  allLabel="All Companies"
                  ariaLabel="Company"
                  className="w-[200px]"
                />
                {/* A company's clients — picked once a company is. */}
                <OptionsFilterSelect
                  value={clientIds[0] ?? 'all'}
                  onChange={(v) => resetToFirstPage(setClientIds)(v === 'all' ? [] : [v])}
                  options={companyClients.map((c) => ({ value: c.id, label: c.clientName }))}
                  allLabel={company ? 'All Clients' : 'Select a company first'}
                  ariaLabel="Client"
                  className="w-[200px]"
                  disabled={!company}
                />
                <OptionsFilterSelect
                  value={roleId}
                  onChange={resetToFirstPage(setRoleId)}
                  options={filterOptions?.roles.map((r) => ({ value: String(r.id), label: r.name }))}
                  allLabel="All Roles"
                  ariaLabel="Role"
                  className="w-[150px]"
                />
                <OptionsFilterSelect
                  value={source}
                  onChange={resetToFirstPage(setSource)}
                  options={filterOptions?.sources}
                  allLabel="All Sources"
                  ariaLabel="Source"
                />
              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="User directory"
          count={usersQ.data?.total}
          noun="user"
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
                      and into the Client column. The email isn't listed —
                      it shows on hover. */}
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span
                      className="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]"
                      title={u.email}
                    >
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
                </TableCell>

                {/* Client and Company: one name and "+N" (all of them on hover) —
                    a migrated ATS user can be on 50+ clients across many companies. */}
                <TableCell className="text-[13px]">
                  <NamesWithMore names={u.assignments.map((a) => a.clientName)} label="clients" />
                </TableCell>
                <TableCell className="text-[13px]">
                  <NamesWithMore names={u.assignments.map((a) => a.companyName)} label="companies" />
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
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>
    </div>
  );
}
