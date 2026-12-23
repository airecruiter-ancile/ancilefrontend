import { ClipboardCheck, Eye, EllipsisVertical, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { auditCells, auditHeads } from '@/components/AuditColumns';
import { CountLink } from '@/components/CountLink';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { DirectoryClientStatusBadge, RecordSourceBadge } from '@/components/StatusBadge';
import { SyncWithStripeButton } from '@/components/SyncWithStripeButton';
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
import { EditClientDialog } from '@/features/clients/EditClientDialog';
import {
  useGetClientFilterOptionsQuery,
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsQuery,
} from '@/features/clients/directoryApi';
import { clientUsersPath, readClientsCompanyFilter } from '@/features/clientUsers/filterLink';
import type { DirectoryClientRow, RecordSource } from '@/types/domain';

/**
 * The Client directory (/api/v1/clients) — separate from the Customer
 * records "Companies" (ClientsListPage.tsx) shows; each row here is a Client
 * belonging to a Company, with its own user count.
 */
export default function ClientsPage() {
  const [search, setSearch] = useState('');
  // A link from the Companies list's client count (filterLink.ts) starts the
  // list on that company.
  const [searchParams] = useSearchParams();
  const [companyFilter, setCompanyFilter] = useState<string>(() => readClientsCompanyFilter(searchParams));
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('newest');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'newest' ? undefined : sort;
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingClient, setEditingClient] = useState<DirectoryClientRow | null>(null);
  const [sourceFilter, setSourceFilter] = useState<RecordSource | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { data: companies = [] } = useGetCompaniesDropdownQuery();
  const { data: filterOptions } = useGetClientFilterOptionsQuery();
  const { data, isLoading, isError, refetch } = useGetDirectoryClientsQuery({
    companyId: companyFilter === 'all' ? undefined : companyFilter,
    search,
    source: sourceFilter === 'all' ? undefined : sourceFilter,
    status: statusFilter === 'all' ? undefined : statusFilter,
    sort: sortParam,
    page,
    pageSize,
  });

  // Every filter change here is a real server-side re-query now — always
  // land back on page 1 so the new filter's own first page shows, not
  // whatever page number the previous filter happened to be on.
  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };
  const handleCompanyFilterChange = resetToFirstPage(setCompanyFilter);
  const handleSearchChange = resetToFirstPage(setSearch);

  const rows = useMemo<DirectoryClientRow[]>(() => data?.rows ?? [], [data]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[17%]">Client name</TableHead>
      <TableHead className="w-[11%]">Code</TableHead>
      <TableHead className="w-[14%]">Company name</TableHead>
      <TableHead className="w-[6%] text-right">Users</TableHead>
      <TableHead className="w-[12%]">Status</TableHead>
      <TableHead className="w-[13%]">Source</TableHead>
      {auditHeads('w-[10%]', { createdBy: false })}
      <TableHead className="w-[7%] text-right">Actions</TableHead>
    </TableRow>
  );

  const companyOptions = companies.map((c) => ({ value: c.id, label: c.companyName }));
  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => handleSearchChange('')),
    ...optionChip('company', 'Company', companyFilter, companyOptions, () => handleCompanyFilterChange('all')),
    ...optionChip('status', 'Status', statusFilter, filterOptions?.statuses, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
    ...optionChip('source', 'Source', sourceFilter, filterOptions?.sources, () =>
      resetToFirstPage(setSourceFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setCompanyFilter('all');
    setSourceFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <EditClientDialog
        client={editingClient}
        open={editingClient !== null}
        onOpenChange={(open) => { if (!open) setEditingClient(null); }}
      />

      <PageHeader
        title="Clients"
        description="Every client and the company it belongs to, at a glance."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Clients' },
        ]}
        actions={
          <Button asChild>
            <Link to="/onboarding">
              <ClipboardCheck className="h-4 w-4" />
              Onboarding Request
            </Link>
          </Button>
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: handleSearchChange,
              placeholder: 'Search by client or company name',
              width: 'w-[280px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={companyFilter}
                  onChange={handleCompanyFilterChange}
                  options={companyOptions}
                  allLabel="All Companies"
                  ariaLabel="Company"
                  className="w-[220px]"
                />
                <OptionsFilterSelect
                  value={statusFilter}
                  onChange={resetToFirstPage(setStatusFilter)}
                  options={filterOptions?.statuses}
                  allLabel="All Status"
                  ariaLabel="Status"
                  className="w-[180px]"
                />
                <OptionsFilterSelect
                  value={sourceFilter}
                  onChange={resetToFirstPage(setSourceFilter)}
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

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Client directory"
          count={data?.total}
          noun="client"
          actions={<SyncWithStripeButton target="subscriptions" />}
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
            minWidthPx={1200}
            className="table-fixed"
            header={tableHeader}
            isLoading={isLoading}
            isError={isError}
            errorState={<TableError entity="clients" onRetry={refetch} />}
            isEmpty={rows.length === 0}
            emptyState={
              <TableEmpty
                entity="clients"
                filtered={search.length > 0 || companyFilter !== 'all'}
                onRetry={refetch}
              />
            }
          >
            {rows.map((c) => (
              <TableRow key={c.id}>
                {/* Client name — links to the Customer detail page (Company
                    Details/Account Summary/tabs) when this client has an
                    onboarding request on file; plain text otherwise. */}
                <TableCell className="font-medium">
                  {c.onboardingRequestId ? (
                    <Link
                      to={`/clients/${c.onboardingRequestId}`}
                      className="hover:underline"
                    >
                      {c.clientName}
                    </Link>
                  ) : (
                    c.clientName
                  )}
                </TableCell>

                {/* Code */}
                <TableCell className="truncate font-mono text-xs text-muted-foreground" title={c.clientCode}>{c.clientCode}</TableCell>

                {/* Company name */}
                <TableCell className="font-semibold">{c.companyName}</TableCell>

                {/* Users — opens Client Users filtered to this client (its
                    company and client); 0 has nothing to show, so no link. */}
                <TableCell className="text-right tabular-nums">
                  <CountLink
                    count={c.userCount}
                    to={clientUsersPath({ companyId: c.companyId, companyName: c.companyName, clientId: c.id })}
                    label={`${c.userCount} ${c.userCount === 1 ? 'user' : 'users'} of ${c.clientName}`}
                  />
                </TableCell>

                {/* Status */}
                <TableCell>
                  <DirectoryClientStatusBadge status={c.status} onboardingStatus={c.onboardingStatus} />
                </TableCell>

                {/* Source — where the client came from */}
                <TableCell>
                  <RecordSourceBadge source={c.source} />
                </TableCell>

                {auditCells(c, { createdBy: false })}

                {/* Actions — View links to the same destination as the name
                    link above, for a client that has an onboarding request
                    on file. Edit is always available. */}
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`${c.clientName} actions`}
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {c.onboardingRequestId && (
                        <DropdownMenuItem asChild>
                          <Link to={`/clients/${c.onboardingRequestId}`}>
                            <Eye className="h-4 w-4" />
                            View
                          </Link>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => setEditingClient(c)}>
                        <SquarePen className="h-4 w-4" />
                        Edit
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
    </div>
  );
}
