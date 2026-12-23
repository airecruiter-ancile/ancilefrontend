import { Eye, ShieldCheck, ShieldMinus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { DateTimeStack } from '@/components/DateTimeStack';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { CompanyStatusBadge, DirectoryClientStatusBadge } from '@/components/StatusBadge';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
import {
  useGetCompanyByIdQuery,
  useGetDirectoryClientsQuery,
  useUpdateClientStatusMutation,
} from '@/features/clients/directoryApi';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatDateTime } from '@/lib/format';
import type { DirectoryClientRow } from '@/types/domain';

/**
 * Company Detail page (2026-09-10) — the eye-button destination on the
 * Companies list, mirroring the existing Client Detail page's pattern:
 * company info up top, its own clients (each linking out to that client's
 * own detail page) below. `useGetDirectoryClientsQuery` is the same
 * server-paginated query `ClientsPage.tsx` uses, scoped to this company via
 * its own `companyId` filter (not fetched-then-filtered client-side, which
 * would have meant paging through every OTHER company's clients too just to
 * find this one's) — `GET companies/:id` returns its own `clients` array
 * too, but without onboardingRequestId/userCount, which these rows need to
 * link out and match the rest of the app.
 */
export default function CompanyDetailPage() {
  const dispatch = useAppDispatch();
  const { companyId } = useParams<{ companyId: string }>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const {
    data: company,
    isLoading: companyLoading,
    isError: companyError,
  } = useGetCompanyByIdQuery(companyId ?? '', { skip: !companyId });
  const { data, isLoading: clientsLoading, isError: clientsError, refetch } =
    useGetDirectoryClientsQuery(
      { companyId: company?.id, page, pageSize },
      { skip: !company?.id },
    );
  const [updateClientStatus, { isLoading: isUpdatingClientStatus }] = useUpdateClientStatusMutation();

  const clients = data?.rows ?? [];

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

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[28%]">Client name</TableHead>
      <TableHead className="w-[18%]">Code</TableHead>
      <TableHead className="w-[7%] text-right">Users</TableHead>
      <TableHead className="w-[15%]">Created by</TableHead>
      <TableHead className="w-[11%]">Created on</TableHead>
      <TableHead className="w-[12%] text-center">Status</TableHead>
      <TableHead className="w-[9%] text-right">Actions</TableHead>
    </TableRow>
  );

  if (!companyLoading && (companyError || !company)) {
    return <TableError entity="company" onRetry={() => window.location.reload()} />;
  }

  // While the company loads, the page keeps its layout (breadcrumbs, field
  // labels, table headers); only the values show placeholders.
  const valueSkeleton = <Skeleton className="inline-block h-4 w-24 align-middle" />;

  return (
    <>
      <PageHeader
        loading={!company}
        title={company?.companyName ?? ''}
        description={company && `Code: ${company.companyCode}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          // The "Companies" nav item/page actually lives at /clients
          // (ClientsListPage) — see this file's own top doc comment.
          { label: 'Companies', href: '/clients' },
          { label: company?.companyName ?? 'Company' },
        ]}
      />

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center gap-x-10 gap-y-2 p-4 text-sm">
          <div>
            <span className="text-muted-foreground">Status: </span>
            {company ? <CompanyStatusBadge status={company.status} /> : valueSkeleton}
          </div>
          <div>
            <span className="text-muted-foreground">Created by: </span>
            {company ? (
              <span className="font-medium">{company.createdByName ?? <EmptyValue />}</span>
            ) : (
              valueSkeleton
            )}
          </div>
          <div>
            <span className="text-muted-foreground">Created on: </span>
            {company ? (
              <span className="font-medium">{formatDateTime(company.createdAt)}</span>
            ) : (
              valueSkeleton
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="flex h-[calc(var(--vh)*100-24rem)] min-h-[420px] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={tableHeader}
            isLoading={companyLoading || clientsLoading}
            isError={clientsError}
            errorState={<TableError entity="clients" onRetry={refetch} />}
            isEmpty={clients.length === 0}
            emptyState={<TableEmpty entity="clients" filtered={false} onRetry={refetch} />}
          >
            {clients.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.clientName}</TableCell>
                <TableCell className="truncate font-mono text-xs text-muted-foreground" title={c.clientCode}>{c.clientCode}</TableCell>
                <TableCell className="text-right tabular-nums">{c.userCount}</TableCell>
                <TableCell>{c.createdByName ?? <EmptyValue />}</TableCell>
                <TableCell className="text-sm text-muted-foreground"><DateTimeStack value={c.createdAt} /></TableCell>
                <TableCell className="text-center">
                  <DirectoryClientStatusBadge status={c.status} onboardingStatus={c.onboardingStatus} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {c.onboardingRequestId && (
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button asChild size="icon" variant="ghost" className="h-8 w-8">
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
                        <TooltipContent>{c.status === 'active' ? 'Deactivate' : 'Activate'}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!clientsLoading && !clientsError && data && clients.length > 0 ? (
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
    </>
  );
}
