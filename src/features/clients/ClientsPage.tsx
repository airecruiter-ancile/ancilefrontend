import { ClipboardCheck, Eye } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { TableEmpty, TableError } from '@/components/TableStates';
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
import { useGetDirectoryClientsQuery } from '@/features/clients/directoryApi';
import { formatDate } from '@/lib/format';
import type { DirectoryClientRow } from '@/types/domain';

/**
 * The Client directory (/api/v1/clients) — separate from the Customer
 * records "Companies" (ClientsListPage.tsx) shows; each row here is a Client
 * belonging to a Company, with its own user count.
 */
export default function ClientsPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, refetch } = useGetDirectoryClientsQuery();

  const rows = useMemo<DirectoryClientRow[]>(() => {
    const list = data ?? [];
    if (!search.trim()) return list;
    const q = search.trim().toLowerCase();
    return list.filter(
      (c) => c.clientName.toLowerCase().includes(q) || c.companyName.toLowerCase().includes(q),
    );
  }, [data, search]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[22%]">Client name</TableHead>
      <TableHead className="w-[16%]">Code</TableHead>
      <TableHead className="w-[22%]">Company name</TableHead>
      <TableHead className="w-[10%] text-right">Users</TableHead>
      <TableHead className="w-[16%]">Created by</TableHead>
      <TableHead className="w-[14%]">Created on</TableHead>
      <TableHead className="w-[10%] text-right">Actions</TableHead>
    </TableRow>
  );

  return (
    <>
      <PageHeader
        title="Clients"
        description="Every client and the company it belongs to, at a glance."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Clients' },
        ]}
        actions={
          <Button asChild>
            <Link to="/onboarding-requests">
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
              onChange: setSearch,
              placeholder: 'Search by client or company name…',
              width: 'w-[280px]',
            }}
            count={`${rows.length} clients`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={tableHeader}
            isLoading={isLoading}
            isError={isError}
            errorState={<TableError entity="clients" onRetry={refetch} />}
            isEmpty={rows.length === 0}
            emptyState={<TableEmpty entity="clients" filtered={search.length > 0} onRetry={refetch} />}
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
                <TableCell>{c.createdByName ?? '—'}</TableCell>

                {/* Created on */}
                <TableCell className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>

                {/* Actions — same destination as the name link above, for
                    a client that has an onboarding request on file. */}
                <TableCell className="text-right">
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
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
