import { Eye } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { CompanyStatusBadge } from '@/components/StatusBadge';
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
import { useGetCompaniesQuery } from '@/features/clients/directoryApi';
import { formatDate } from '@/lib/format';
import type { CompanyRow } from '@/types/domain';

export default function ClientsListPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const { data, isLoading, isError, refetch } = useGetCompaniesQuery();

  const rows = useMemo<CompanyRow[]>(() => {
    let list = data ?? [];
    if (statusFilter !== 'all') {
      list = list.filter((c) => c.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((c) => c.companyName.toLowerCase().includes(q));
    }
    return list;
  }, [data, statusFilter, search]);

  const tableHeader = (
    <TableRow>
      <TableHead className="w-[26%]">Company name</TableHead>
      <TableHead className="w-[16%]">Code</TableHead>
      <TableHead className="w-[12%] text-right">No of clients</TableHead>
      <TableHead className="w-[16%]">Created on</TableHead>
      <TableHead className="w-[18%]">Created by</TableHead>
      <TableHead className="w-[12%] text-center">Status</TableHead>
      <TableHead className="w-[10%] text-right">Actions</TableHead>
    </TableRow>
  );

  return (
    <>
      <PageHeader
        title="Companies"
        description="All companies in the directory and their account status"
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Companies' },
        ]}
      />

      {/* Filter card */}
      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by company name…',
              width: 'w-[280px]',
            }}
            filters={
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            }
            count={`${rows.length} companies`}
          />
        </CardContent>
      </Card>

      {/* Table card */}
      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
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
                <TableCell className="font-mono text-xs text-muted-foreground">{c.companyCode}</TableCell>

                {/* No of clients */}
                <TableCell className="text-right tabular-nums">{c.clientCount}</TableCell>

                {/* Created on */}
                <TableCell className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>

                {/* Created by */}
                <TableCell>{c.createdByName ?? '—'}</TableCell>

                {/* Status */}
                <TableCell className="text-center">
                  <CompanyStatusBadge status={c.status} />
                </TableCell>

                {/* Actions */}
                <TableCell className="text-right">
                  <TooltipProvider delayDuration={300}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button asChild size="icon" variant="ghost" className="h-8 w-8">
                          <Link to={`/companies/${c.id}`} aria-label={`View ${c.companyName}`}>
                            <Eye className="h-4 w-4" aria-hidden />
                          </Link>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>View</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
