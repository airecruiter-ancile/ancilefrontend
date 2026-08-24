import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useGetPlansQuery, useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { ProductId } from '@/types/domain';

type ProductFilter = ProductId | 'all';
type StatusFilter = 'all' | 'active' | 'inactive' | 'archived';

export default function PlansPage() {
  const dispatch = useAppDispatch();
  const plansQ = useGetPlansQuery();
  const productsQ = useGetProductsQuery();
  const [productFilter, setProductFilter] = useState<ProductFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const productNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of productsQ.data ?? []) map[p.id] = p.name;
    return map;
  }, [productsQ.data]);

  const filteredPlans = useMemo(() => {
    return (plansQ.data ?? []).filter((p) => {
      if (productFilter !== 'all' && p.productId !== productFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [plansQ.data, productFilter, statusFilter]);

  const handleAddPlan = () => {
    dispatch(
      toastPushed({
        variant: 'info',
        message: 'Plan editor lands with the next commercial spec.',
      }),
    );
  };

  return (
    <>
      <PageHeader
        title="Plans & Pricing"
        description="Configure commercial plans with pricing and usage entitlements. Every plan attaches to exactly one product."
        actions={
          <Button onClick={handleAddPlan}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add plan
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap gap-3">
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
            <div className="ml-auto self-center text-xs text-muted-foreground">
              {filteredPlans.length} plan{filteredPlans.length === 1 ? '' : 's'}
            </div>
          </div>

          {plansQ.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-11" />
              ))}
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Plan name</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Monthly price</TableHead>
                    <TableHead className="text-right">Annual price</TableHead>
                    <TableHead>Usage limit</TableHead>
                    <TableHead>Billing cycle</TableHead>
                    <TableHead className="text-right">Subscribers</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPlans.map((plan) => (
                    <TableRow key={plan.id}>
                      <TableCell className="font-medium">{plan.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {productNameById[plan.productId] ?? plan.productId}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(plan.monthlyPrice)}/mo
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(plan.annualPrice)}/yr
                      </TableCell>
                      <TableCell>
                        {plan.usageLimit === 'unlimited'
                          ? 'Unlimited'
                          : `${plan.usageLimit.toLocaleString('en-US')} / mo`}
                      </TableCell>
                      <TableCell className="text-xs">Monthly · Annual</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {mockSubscriberCount(plan.name)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={plan.status === 'active' ? 'success' : 'muted'}
                        >
                          {plan.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleAddPlan}
                        >
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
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
