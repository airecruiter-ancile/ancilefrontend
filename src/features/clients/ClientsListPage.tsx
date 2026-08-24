import { Download, Eye, Plus, Search, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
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

      {/* Single card: toolbar + table combined, matching prototype layout */}
      <Card>
        <CardContent className="p-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 border-b p-4">
            <div className="relative w-[280px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by company name or ID…"
                className="pl-9"
                aria-label="Search customers"
              />
            </div>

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

            <div className="ml-auto text-sm text-muted-foreground whitespace-nowrap">
              {rows.length} customers
            </div>
          </div>

          {/* Table / states */}
          {isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : isError ? (
            <EmptyState
              title="Couldn't load customers"
              description="Something went wrong fetching the customer list."
              action={
                <Button variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No customers match your filters"
              description="Try a different name, ID or filter combination."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Products</TableHead>
                  <TableHead>Subscriptions</TableHead>
                  <TableHead className="text-right">Users</TableHead>
                  <TableHead className="text-right">MRR</TableHead>
                  <TableHead>Onboarding</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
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
                    <TableCell>
                      <Badge variant={ONBOARDING_VARIANT[c.status]}>
                        {ONBOARDING_LABEL[c.status]}
                      </Badge>
                    </TableCell>

                    {/* Status */}
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[c.status]}>
                        {SHORT_STATUS_LABEL[c.status]}
                      </Badge>
                    </TableCell>

                    {/* Actions */}
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <TooltipProvider delayDuration={300}>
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
                        </TooltipProvider>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
