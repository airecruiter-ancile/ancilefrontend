import { LayoutGrid, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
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
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import {
  useGetPackagesQuery,
  useGetPlansQuery,
  useGetProductsQuery,
} from '@/features/products/api';
import { useGetSubscriptionsQuery } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';

export default function PackagesPage() {
  const dispatch = useAppDispatch();
  const packagesQ = useGetPackagesQuery();
  const productsQ = useGetProductsQuery();
  const plansQ = useGetPlansQuery(['manual-recruitment', 'ai-recruitment', 'video-interview']);
  const subsQ = useGetSubscriptionsQuery();
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('all');

  const productName = useMemo(() => {
    const map = new Map<string, string>();
    (productsQ.data ?? []).forEach((p) => map.set(p.id, p.name));
    return map;
  }, [productsQ.data]);

  const cheapestMonthlyPerProduct = useMemo(() => {
    const map = new Map<string, number>();
    (plansQ.data ?? []).filter((p) => p.planType === 'monthly').forEach((plan) => {
      const cur = map.get(plan.productId);
      if (cur === undefined || plan.price < cur) {
        map.set(plan.productId, plan.price);
      }
    });
    return map;
  }, [plansQ.data]);

  const subscribersByPackageName = useMemo(() => {
    const map = new Map<string, number>();
    (subsQ.data ?? []).forEach((s) => {
      const key = s.productOrPackage;
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [subsQ.data]);

  const allRows = packagesQ.data ?? [];

  const filteredRows = useMemo(() => {
    return allRows.filter((pkg) => {
      if (search.trim()) {
        if (!pkg.name.toLowerCase().includes(search.toLowerCase())) return false;
      }
      if (productFilter !== 'all' && !pkg.productIds.includes(productFilter as import('@/types/domain').ProductId)) return false;
      return true;
    });
  }, [allRows, search, productFilter]);

  const isLoading = packagesQ.isLoading || productsQ.isLoading || plansQ.isLoading;

  return (
    <>
      <PageHeader
        title="Packages"
        description="Pre-configured product bundles at combined pricing (BRD §9). Funnel is always included."
        actions={
          <Button
            onClick={() =>
              dispatch(
                toastPushed({
                  variant: 'info',
                  message:
                    'Create-package flow lands with the pricing-catalogue admin spec.',
                }),
              )
            }
          >
            <Plus className="mr-2 h-4 w-4" />
            Create package
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search packages…',
              width: 'w-[220px]',
            }}
            filters={
              <div className="w-48">
                <Select value={productFilter} onValueChange={setProductFilter}>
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
            }
            count={`${filteredRows.length} package${filteredRows.length === 1 ? '' : 's'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Package</TableHead>
                <TableHead>Included products</TableHead>
                <TableHead className="text-right">Monthly</TableHead>
                <TableHead className="text-right">Annual</TableHead>
                <TableHead className="text-right">Savings vs individual</TableHead>
                <TableHead className="text-right">Active subs</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={filteredRows.length === 0}
            emptyState={
              <EmptyState
                variant="inline"
                icon={<LayoutGrid className="h-6 w-6" />}
                title="No packages found"
                description={
                  search || productFilter !== 'all'
                    ? 'No packages match your current filters.'
                    : 'Package bundles will appear here once Product configures them.'
                }
              />
            }
          >
            {filteredRows.map((pkg) => {
              const individualSum = pkg.productIds.reduce(
                (sum, id) => sum + (cheapestMonthlyPerProduct.get(id) ?? 0),
                0,
              );
              const monthlySavings = individualSum - pkg.monthlyPrice;
              const annualPrice = pkg.monthlyPrice * 12;
              const subscriberCount =
                subscribersByPackageName.get(pkg.name) ?? 0;

              return (
                <TableRow key={pkg.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">
                      {pkg.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {pkg.id}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {pkg.productIds.map((pid) => (
                        <Badge key={pid} variant="info">
                          {productName.get(pid) ?? pid}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(pkg.monthlyPrice)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(annualPrice)}
                  </TableCell>
                  <TableCell className="text-right">
                    {monthlySavings > 0 ? (
                      <span className="font-medium text-emerald-700">
                        Save {formatCurrency(monthlySavings)}/mo
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {subscriberCount}
                  </TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
      </Card>
    </>
  );
}
