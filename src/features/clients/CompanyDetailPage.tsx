import { Eye } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { CompanyStatusBadge } from '@/components/StatusBadge';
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
import { useGetCompanyByIdQuery, useGetDirectoryClientsQuery } from '@/features/clients/directoryApi';
import { formatDate } from '@/lib/format';

/**
 * Company Detail page (2026-09-10) — the eye-button destination on the
 * Companies list, mirroring the existing Client Detail page's pattern:
 * company info up top, its own clients (each linking out to that client's
 * own detail page) below. `useGetDirectoryClientsQuery` is the same
 * capped-page query `ClientsPage.tsx` already uses, filtered client-side by
 * this company's numeric id — `GET companies/:id` returns its own `clients`
 * array too, but without onboardingRequestId/userCount, which these rows
 * need to link out and match the rest of the app.
 */
export default function CompanyDetailPage() {
  const { companyId } = useParams<{ companyId: string }>();
  const {
    data: company,
    isLoading: companyLoading,
    isError: companyError,
  } = useGetCompanyByIdQuery(companyId ?? '', { skip: !companyId });
  const { data: allClients, isLoading: clientsLoading, isError: clientsError, refetch } =
    useGetDirectoryClientsQuery();

  const clients = useMemo(
    () => (allClients ?? []).filter((c) => c.companyId === company?.companyId),
    [allClients, company],
  );

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[28%]">Client name</TableHead>
      <TableHead className="w-[20%]">Code</TableHead>
      <TableHead className="w-[14%] text-right">Users</TableHead>
      <TableHead className="w-[18%]">Created by</TableHead>
      <TableHead className="w-[10%]">Created on</TableHead>
      <TableHead className="w-[10%] text-right">Actions</TableHead>
    </TableRow>
  );

  if (companyLoading) {
    return (
      <>
        <Skeleton className="mb-6 h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </>
    );
  }

  if (companyError || !company) {
    return <TableError entity="company" onRetry={() => window.location.reload()} />;
  }

  return (
    <>
      <PageHeader
        title={company.companyName}
        description={`Code: ${company.companyCode}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          // The "Companies" nav item/page actually lives at /clients
          // (ClientsListPage) — see this file's own top doc comment.
          { label: 'Companies', href: '/clients' },
          { label: company.companyName },
        ]}
      />

      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center gap-x-10 gap-y-2 p-4 text-sm">
          <div>
            <span className="text-muted-foreground">Status: </span>
            <CompanyStatusBadge status={company.status} />
          </div>
          <div>
            <span className="text-muted-foreground">Created by: </span>
            <span className="font-medium">{company.createdByName ?? '—'}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Created on: </span>
            <span className="font-medium">{formatDate(company.createdAt)}</span>
          </div>
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-24rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={tableHeader}
            isLoading={clientsLoading}
            isError={clientsError}
            errorState={<TableError entity="clients" onRetry={refetch} />}
            isEmpty={clients.length === 0}
            emptyState={<TableEmpty entity="clients" filtered={false} onRetry={refetch} />}
          >
            {clients.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.clientName}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{c.clientCode}</TableCell>
                <TableCell className="text-right tabular-nums">{c.userCount}</TableCell>
                <TableCell>{c.createdByName ?? '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>
                <TableCell className="text-right">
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
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
