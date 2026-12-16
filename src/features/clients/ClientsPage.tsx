import { ClipboardCheck, Eye, EllipsisVertical, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { auditCells, auditHeads } from '@/components/AuditColumns';
import { CountLink } from '@/components/CountLink';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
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
import { EditClientDialog } from '@/features/clients/EditClientDialog';
import {
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsQuery,
} from '@/features/clients/directoryApi';
import { clientUsersPath, readClientsCompanyFilter } from '@/features/clientUsers/filterLink';
import type { DirectoryClientRow } from '@/types/domain';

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
  const { data: companies = [] } = useGetCompaniesDropdownQuery();
  const { data, isLoading, isError, refetch } = useGetDirectoryClientsQuery({
    companyId: companyFilter === 'all' ? undefined : companyFilter,
    search,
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

  return (
    <>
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
              onChange: handleSearchChange,
              placeholder: 'Search by client or company name…',
              width: 'w-[280px]',
            }}
            filters={
              <Select value={companyFilter} onValueChange={handleCompanyFilterChange}>
                <SelectTrigger className="w-[220px]">
                  <SelectValue placeholder="All Companies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Companies</SelectItem>
                  {companies.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.companyName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
            count={`${data?.total ?? rows.length} clients`}
            // Refreshes every client's subscriptions (status and plan) from
            // Stripe; client contact details stay as entered in BM.
            actions={<SyncWithStripeButton target="subscriptions" />}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] min-h-[420px] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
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
        ) : null}
      </Card>
    </>
  );
}
