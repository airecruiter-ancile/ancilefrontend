import { Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { TableEmpty, TableError } from '@/components/TableStates';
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
import { useGetAllPlansQuery, useGetProductsQuery } from '@/features/products/api';
import { formatCurrency } from '@/lib/format';
import type { Plan, ProductId } from '@/types/domain';

import { CreateEditPlanDialog } from './CreateEditPlanDialog';

type ProductFilter = ProductId | 'all';
type StatusFilter = 'all' | 'active' | 'inactive' | 'archived';

export default function PlansPage() {
  const { data: plansData, isLoading: plansIsLoading, isError: plansIsError, refetch: plansRefetch } = useGetAllPlansQuery();
  const productsQ = useGetProductsQuery();
  const [productFilter, setProductFilter] = useState<ProductFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  const productNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of productsQ.data ?? []) {
      map[p.id] = p.name;
      map[p.backendId] = p.name;
    }
    return map;
  }, [productsQ.data]);

  const filteredPlans = useMemo(() => {
    return (plansData ?? []).filter((p) => {
      if (productFilter !== 'all' && p.productId !== productFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [plansData, productFilter, statusFilter]);

  const handleAddPlan = () => {
    setEditingPlan(null);
    setDialogOpen(true);
  };

  const handleEditPlan = (plan: Plan) => {
    setEditingPlan(plan);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingPlan(null);
  };

  return (
    <>
      <PageHeader
        title="Packages"
        description="Configure commercial plans with pricing and usage entitlements. Every plan attaches to exactly one product."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Packages' },
        ]}
        actions={
          <Button onClick={handleAddPlan}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add Package
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            filters={
              <>
                <div className="w-48">
                  <Select
                    value={productFilter}
                    onValueChange={(v) => setProductFilter(v as ProductFilter)}
                  >
                    <SelectTrigger aria-label="Filter by product">
                      <SelectValue placeholder="All products" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All products</SelectItem>
                      {(productsQ.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-40">
                  <Select
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                  >
                    <SelectTrigger aria-label="Filter by status">
                      <SelectValue placeholder="All status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All status</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
            count={`${filteredPlans.length} plan${filteredPlans.length === 1 ? '' : 's'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Plan name</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Billing type</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Usage limit</TableHead>
                <TableHead className="text-right">Subscribers</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={plansIsLoading}
            isEmpty={filteredPlans.length === 0}
            isError={plansIsError}
            errorState={<TableError entity="plans" onRetry={plansRefetch} />}
            emptyState={<TableEmpty entity="plans" filtered={productFilter !== 'all' || statusFilter !== 'all'} onRetry={plansRefetch} />}
          >
            {filteredPlans.map((plan) => (
              <TableRow key={plan.id}>
                <TableCell className="font-medium">{plan.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  {productNameById[plan.productId] ?? plan.productId}
                </TableCell>
                <TableCell>
                  {plan.planType === 'annual' ? 'Annual' : 'Monthly'}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(plan.price)}/{plan.planType === 'annual' ? 'yr' : 'mo'}
                </TableCell>
                <TableCell>
                  {plan.usageLimit === 'unlimited'
                    ? 'Unlimited'
                    : `${plan.usageLimit.toLocaleString('en-US')} / mo`}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {mockSubscriberCount(plan.name)}
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    variant={plan.status === 'active' ? 'success' : 'muted'}
                  >
                    {plan.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <TooltipProvider delayDuration={300}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          onClick={() => handleEditPlan(plan)}
                        >
                          <Pencil className="h-5 w-5" />
                          <span className="sr-only">Edit</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Edit</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

      {editingPlan ? (
        <CreateEditPlanDialog
          open={dialogOpen}
          onClose={handleCloseDialog}
          mode="edit"
          plan={editingPlan}
          products={productsQ.data ?? []}
        />
      ) : (
        <CreateEditPlanDialog
          open={dialogOpen}
          onClose={handleCloseDialog}
          mode="create"
          products={productsQ.data ?? []}
        />
      )}
    </>
  );
}

// Subscriber count is display-only for the catalogue view — kept aligned with
// the V2 prototype without introducing a dedicated aggregate query.
function mockSubscriberCount(planName: string): number {
  const map: Record<string, number> = {
    'AI Starter': 34,
    'AI Standard': 64,
    'AI Professional': 22,
    'Video Standard': 54,
    'Manual Standard': 42,
  };
  return map[planName] ?? 0;
}
