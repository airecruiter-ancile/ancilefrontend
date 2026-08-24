import { LayoutGrid, Plus } from 'lucide-react';
import { useMemo } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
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

/**
 * Package = pre-configured product bundle at a combined price (BRD §9).
 * The page renders a management-style table: which products are in each
 * bundle, monthly vs annual price, savings vs summing the individual plans,
 * and how many active subscriptions currently reference the package.
 */
export default function PackagesPage() {
  const dispatch = useAppDispatch();
  const packagesQ = useGetPackagesQuery();
  const productsQ = useGetProductsQuery();
  const plansQ = useGetPlansQuery();
  const subsQ = useGetSubscriptionsQuery();

  const productName = useMemo(() => {
    const map = new Map<string, string>();
    (productsQ.data ?? []).forEach((p) => map.set(p.id, p.name));
    return map;
  }, [productsQ.data]);

  const cheapestMonthlyPerProduct = useMemo(() => {
    const map = new Map<string, number>();
    (plansQ.data ?? []).forEach((plan) => {
      const cur = map.get(plan.productId);
      if (cur === undefined || plan.monthlyPrice < cur) {
        map.set(plan.productId, plan.monthlyPrice);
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

  const rows = packagesQ.data ?? [];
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
            <Plus className="h-4 w-4" />
            Create package
          </Button>
        }
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<LayoutGrid className="h-6 w-6" />}
              title="No packages configured"
              description="Package bundles will appear here once Product configures them."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Package</TableHead>
                  <TableHead>Included products</TableHead>
                  <TableHead className="text-right">Monthly</TableHead>
                  <TableHead className="text-right">Annual</TableHead>
                  <TableHead className="text-right">Savings vs individual</TableHead>
                  <TableHead className="text-right">Active subs</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((pkg) => {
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
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
