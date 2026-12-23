import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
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
  useGetPackagesDropdownQuery,
  useGetPackagesListQuery,
  useGetProductsQuery,
} from '@/features/products/api';
import { useGetSubscriptionsForCountingQuery } from '@/features/subscriptions/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';

export default function PackagesPage() {
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  const [productFilter, setProductFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const packagesQ = useGetPackagesListQuery({
    search,
    productId: productFilter === 'all' ? undefined : productFilter,
    page,
    pageSize,
  });
  // Full, unpaginated catalog — needed for the "cheapest monthly price per
  // product" cross-reference below, which must see every package, not just
  // the current page, to compute correctly.
  const packagesDropdownQ = useGetPackagesDropdownQuery();
  const productsQ = useGetProductsQuery();
  const subsQ = useGetSubscriptionsForCountingQuery();

  // Map backend UUID → product name
  const productNameByUuid = useMemo(() => {
    const map = new Map<string, string>();
    (productsQ.data ?? []).forEach((p) => map.set(p.backendId, p.name));
    return map;
  }, [productsQ.data]);

  // Cheapest MONTHLY price per frontend ProductId (derived from EVERY
  // package, not just the current page — packagesDropdownQ, not packagesQ).
  const cheapestMonthlyByFrontendId = useMemo(() => {
    const map = new Map<string, number>();
    const products = productsQ.data ?? [];
    (packagesDropdownQ.data ?? []).forEach((pkg) => {
      const monthly = pkg.pricing.find((p) => p.priceType === 'MONTHLY');
      if (!monthly || monthly.priceValue <= 0) return;
      pkg.products.forEach((pp) => {
        const product = products.find((p) => p.backendId === pp.productId);
        if (!product) return;
        const cur = map.get(product.id);
        if (cur === undefined || monthly.priceValue < cur) {
          map.set(product.id, monthly.priceValue);
        }
      });
    });
    return map;
  }, [packagesDropdownQ.data, productsQ.data]);

  const subscribersByPackageName = useMemo(() => {
    const map = new Map<string, number>();
    (subsQ.data ?? []).forEach((s) => {
      const key = s.productOrPackage;
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [subsQ.data]);

  const filteredRows = packagesQ.data?.rows ?? [];

  const isLoading = packagesQ.isLoading || productsQ.isLoading;
  const isError = packagesQ.isError;
  const refetch = packagesQ.refetch;

  return (
    <>
      <PageHeader
        title="Packages"
        description="Pre-configured product bundles at combined pricing (BRD §9). Funnel is always included."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Packages' },
        ]}
        actions={
          <Button
            onClick={() =>
              dispatch(
                toastPushed({
                  variant: 'info',
                  message: 'Create-package flow lands with the pricing-catalogue admin spec.',
                }),
              )
            }
          >
            <Plus className="h-4 w-4" />
            Create package
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search packages',
              width: 'w-[220px]',
            }}
            filters={
              <div className="w-48">
                <Select value={productFilter} onValueChange={resetToFirstPage(setProductFilter)}>
                  <SelectTrigger aria-label="Filter by product">
                    <SelectValue placeholder="All products" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All products</SelectItem>
                    {(productsQ.data ?? []).map((p) => (
                      <SelectItem key={p.backendId} value={p.backendId}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            }
            count={`${packagesQ.data?.total ?? filteredRows.length} package${(packagesQ.data?.total ?? filteredRows.length) === 1 ? '' : 's'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(var(--vh)*100-20rem)] min-h-[420px] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[20%]">Package</TableHead>
                <TableHead className="w-[26%]">Included products</TableHead>
                <TableHead className="w-[12%] text-right">Monthly</TableHead>
                <TableHead className="w-[12%] text-right">Annual</TableHead>
                <TableHead className="w-[16%] text-right">Savings vs individual</TableHead>
                <TableHead className="w-[14%] text-right">Active subs</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={filteredRows.length === 0}
            isError={isError}
            errorState={<TableError entity="packages" onRetry={refetch} />}
            emptyState={
              <TableEmpty
                entity="packages"
                filtered={search !== '' || productFilter !== 'all'}
                onRetry={refetch}
              />
            }
          >
            {filteredRows.map((pkg) => {
              // Sum cheapest monthly plan price for each product in this package
              const individualSum = pkg.products.reduce((sum, pp) => {
                const product = productsQ.data?.find((p) => p.backendId === pp.productId);
                const price = product ? cheapestMonthlyByFrontendId.get(product.id) : undefined;
                return sum + (price ?? 0);
              }, 0);

              const monthlyPrice = pkg.pricing.find((p) => p.priceType === 'MONTHLY')?.priceValue ?? 0;
              const yearlyPrice = pkg.pricing.find((p) => p.priceType === 'YEARLY')?.priceValue ?? null;
              const monthlySavings = monthlyPrice > 0 ? individualSum - monthlyPrice : 0;
              const annualPrice = yearlyPrice ?? (monthlyPrice > 0 ? monthlyPrice * 12 : null);
              const subscriberCount = subscribersByPackageName.get(pkg.name) ?? 0;

              return (
                <TableRow key={pkg.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{pkg.name}</div>
                    <div className="text-xs text-muted-foreground">{pkg.id}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {pkg.products.map((pp) => (
                        <Badge key={pp.productId} variant="info">
                          {productNameByUuid.get(pp.productId) ?? pp.productId}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {monthlyPrice > 0 ? formatCurrency(monthlyPrice) : '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {annualPrice !== null && annualPrice > 0 ? formatCurrency(annualPrice) : '—'}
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
                  <TableCell className="text-right tabular-nums">{subscriberCount}</TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
        {!isLoading && !isError && packagesQ.data && filteredRows.length > 0 ? (
          <PaginationFooter
            page={packagesQ.data.page}
            totalPages={packagesQ.data.totalPages}
            total={packagesQ.data.total}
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
