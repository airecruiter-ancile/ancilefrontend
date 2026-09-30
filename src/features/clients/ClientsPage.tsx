import { ClipboardCheck, Eye, ShieldCheck, ShieldMinus, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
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
import { EditClientDialog } from '@/features/clients/EditClientDialog';
import {
  useGetCompaniesDropdownQuery,
  useGetDirectoryClientsQuery,
  useUpdateClientStatusMutation,
} from '@/features/clients/directoryApi';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDate } from '@/lib/format';
import type { DirectoryClientRow } from '@/types/domain';

/**
 * The Client directory (/api/v1/clients) — separate from the Customer
 * records "Companies" (ClientsListPage.tsx) shows; each row here is a Client
 * belonging to a Company, with its own user count.
 */
export default function ClientsPage() {
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [editingClient, setEditingClient] = useState<DirectoryClientRow | null>(null);
  const { data: companies = [] } = useGetCompaniesDropdownQuery();
  const { data, isLoading, isError, refetch } = useGetDirectoryClientsQuery({
    companyId: companyFilter === 'all' ? undefined : companyFilter,
    search,
    page,
    pageSize,
  });
  const [updateClientStatus, { isLoading: isUpdatingClientStatus }] =
    useUpdateClientStatusMutation();

  const handleToggleClientStatus = async (client: DirectoryClientRow) => {
    const nextStatus = client.status === 'active' ? 'inactive' : 'active';
    try {
      await updateClientStatus({ id: client.id, status: nextStatus }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${client.clientName} ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`,
        }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not update client status.' }));
    }
  };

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
      <TableHead className="w-[24%]">Client name</TableHead>
      <TableHead className="w-[14%]">Code</TableHead>
      <TableHead className="w-[19%]">Company name</TableHead>
      <TableHead className="w-[9%] text-right">Users</TableHead>
      <TableHead className="w-[14%]">Created by</TableHead>
      <TableHead className="w-[11%]">Created on</TableHead>
      <TableHead className="w-[9%] text-right">Actions</TableHead>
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
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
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
                <TableCell className="font-mono text-xs text-muted-foreground">{c.clientCode}</TableCell>

                {/* Company name */}
                <TableCell className="font-semibold">{c.companyName}</TableCell>

                {/* Users */}
                <TableCell className="text-right tabular-nums">{c.userCount}</TableCell>

                {/* Created by */}
                <TableCell>{c.createdByName ?? <EmptyValue />}</TableCell>

                {/* Created on */}
                <TableCell className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>

                {/* Actions — View links to the same destination as the name
                    link above, for a client that has an onboarding request
                    on file. Edit is always available. */}
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {c.onboardingRequestId && (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              asChild
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                            >
                              <Link
                                to={`/clients/${c.onboardingRequestId}`}
                                aria-label={`View ${c.clientName}`}
                              >
                                <Eye className="h-4 w-4" aria-hidden />
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>View</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}

                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => setEditingClient(c)}
                            aria-label={`Edit ${c.clientName}`}
                          >
                            <SquarePen className="h-4 w-4" aria-hidden />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className={
                              c.status === 'active'
                                ? 'h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700'
                                : 'h-8 w-8 text-green-600 hover:bg-green-50 hover:text-green-700'
                            }
                            disabled={isUpdatingClientStatus}
                            onClick={() => handleToggleClientStatus(c)}
                          >
                            {c.status === 'active' ? (
                              <ShieldMinus className="h-4 w-4" aria-hidden />
                            ) : (
                              <ShieldCheck className="h-4 w-4" aria-hidden />
                            )}
                            <span className="sr-only">
                              {c.status === 'active' ? 'Deactivate' : 'Activate'}
                            </span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {c.status === 'active' ? 'Deactivate' : 'Activate'}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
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
