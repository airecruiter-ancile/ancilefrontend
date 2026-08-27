import { Download, Eye, Plus, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { EditCustomerDialog } from '@/features/clients/EditCustomerDialog';
import { useGetClientsQuery } from '@/features/clients/api';
import { formatCurrency } from '@/lib/format';
import type { Client, ClientStatus, ProductId } from '@/types/domain';

const SHORT_STATUS_LABEL: Record<ClientStatus, string> = {
  active: 'Active',
  payment_failed: 'Pmt Failed',
  paused: 'Paused',
  pending_activation: 'Pending',
  suspended: 'Suspended',
  draft: 'Draft',
};

type BadgeVariant = 'success' | 'destructive' | 'warning' | 'purple' | 'muted' | 'info' | 'default' | 'secondary' | 'outline';

const STATUS_VARIANT: Record<ClientStatus, BadgeVariant> = {
  active: 'success',
  payment_failed: 'destructive',
  paused: 'warning',
  pending_activation: 'warning',
  suspended: 'destructive',
  draft: 'muted',
};

// Onboarding badge: reflects whether the client is live in the system
const ONBOARDING_LABEL: Record<ClientStatus, string> = {
  active: 'Active',
  payment_failed: 'Active',
  paused: 'Paused',
  pending_activation: 'Pending',
  suspended: 'Suspended',
  draft: 'Pending',
};

const ONBOARDING_VARIANT: Record<ClientStatus, BadgeVariant> = {
  active: 'success',
  payment_failed: 'success',
  paused: 'warning',
  pending_activation: 'warning',
  suspended: 'destructive',
  draft: 'muted',
};

const PRODUCT_LABEL: Record<ProductId, string> = {
  'manual-recruitment': 'Manual',
  'ai-recruitment': 'AI Recruitment',
  'video-interview': 'Video Interview',
  'complete-suite': 'Complete Suite',
};

function getProductDisplay(productIds: ProductId[]): string {
  if (productIds.length === 3) return 'Complete Suite';
  if (productIds.length === 0) return '—';
  return productIds.map((pid) => PRODUCT_LABEL[pid]).join(' + ');
}

export default function ClientsListPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  const { data, isLoading, isError, refetch } = useGetClientsQuery({ search });

  const rows = useMemo<Client[]>(() => {
    let list = data ?? [];
    if (statusFilter !== 'all') {
      list = list.filter((c) => c.status === statusFilter);
    }
    if (productFilter !== 'all') {
      list = list.filter((c) => c.productIds.includes(productFilter as ProductId));
    }
    return list;
  }, [data, statusFilter, productFilter]);

  const tableHeader = (
    <TableRow>
      <TableHead>Customer</TableHead>
      <TableHead>ID</TableHead>
      <TableHead>Products</TableHead>
      <TableHead>Subscriptions</TableHead>
      <TableHead className="text-right">Users</TableHead>
      <TableHead className="text-right">MRR</TableHead>
      <TableHead className="text-center">Onboarding</TableHead>
      <TableHead className="text-center">Status</TableHead>
      <TableHead className="text-right">Actions</TableHead>
    </TableRow>
  );

  const errorEmptyState = (
    <EmptyState
      variant="inline"
      title="Couldn't load customers"
      description="Something went wrong fetching the customer list."
      action={
        <Button variant="outline" onClick={() => refetch()}>
          Retry
        </Button>
      }
    />
  );

  const noResultsEmptyState = (
    <EmptyState
      variant="inline"
      title="No customers match your filters"
      description="Try a different name, ID or filter combination."
    />
  );

  return (
    <>
      {editingClient && (
        <EditCustomerDialog
          client={editingClient}
          open={Boolean(editingClient)}
          onOpenChange={(open) => { if (!open) setEditingClient(null); }}
        />
      )}
      <PageHeader
        title="Customers"
        description="All onboarded client companies and their account status"
        actions={
          <>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Export
            </Button>
            <Button asChild>
              <Link to="/onboarding">
                <Plus className="h-4 w-4" />
                Onboard Client
              </Link>
            </Button>
          </>
        }
      />

      {/* Filter card */}
      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by company name or ID…',
              width: 'w-[280px]',
            }}
            filters={
              <>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[140px]">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="payment_failed">Pmt Failed</SelectItem>
                    <SelectItem value="pending_activation">Pending</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={productFilter} onValueChange={setProductFilter}>
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="All Products" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Products</SelectItem>
                    <SelectItem value="manual-recruitment">Manual Recruitment</SelectItem>
                    <SelectItem value="ai-recruitment">AI Recruitment</SelectItem>
                    <SelectItem value="video-interview">Video Interview</SelectItem>
                  </SelectContent>
                </Select>
              </>
            }
            count={`${rows.length} customers`}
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
            errorState={errorEmptyState}
            isEmpty={rows.length === 0}
            emptyState={noResultsEmptyState}
          >
            {rows.map((c) => (
              <TableRow key={c.id}>
                {/* Customer */}
                <TableCell>
                  <Link
                    to={`/clients/${c.id}`}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    {c.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">
                    {c.contactName} · {c.contactEmail}
                  </div>
                </TableCell>

                {/* ID */}
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {c.id}
                </TableCell>

                {/* Products */}
                <TableCell className="text-sm">
                  {getProductDisplay(c.productIds)}
                </TableCell>

                {/* Subscriptions */}
                <TableCell className="text-sm">
                  {c.subscriptionSummary ?? '—'}
                </TableCell>

                {/* Users */}
                <TableCell className="text-right tabular-nums">
                  {c.clientUserCount}
                </TableCell>

                {/* MRR */}
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(c.mrr)}
                </TableCell>

                {/* Onboarding */}
                <TableCell className="text-center">
                  <Badge variant={ONBOARDING_VARIANT[c.status]}>
                    {ONBOARDING_LABEL[c.status]}
                  </Badge>
                </TableCell>

                {/* Status */}
                <TableCell className="text-center">
                  <Badge variant={STATUS_VARIANT[c.status]}>
                    {SHORT_STATUS_LABEL[c.status]}
                  </Badge>
                </TableCell>

                {/* Actions */}
                <TableCell className="text-right">
                  <TooltipProvider delayDuration={300}>
                    <div className="flex items-center justify-end gap-1">
                      {/* Fixed-width slot: always occupies space so Eye icon never shifts */}
                      <div className="w-8 shrink-0">
                        {c.status === 'active' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={() => setEditingClient(c)}
                              >
                                <SquarePen className="h-4 w-4" />
                                <span className="sr-only">Edit</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Edit</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0">
                            <Link to={`/clients/${c.id}`}>
                              <Eye className="h-4 w-4" />
                              <span className="sr-only">Details</span>
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Details</TooltipContent>
                      </Tooltip>
                    </div>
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
