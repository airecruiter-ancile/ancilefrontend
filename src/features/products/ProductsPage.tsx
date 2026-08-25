import { FileText, Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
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
import { CreateEditProductDialog } from '@/features/products/CreateEditProductDialog';
import { useGetPlansQuery, useGetProductsQuery } from '@/features/products/api';
import type { Product } from '@/types/domain';

export default function ProductsPage() {
  const productsQ = useGetProductsQuery();
  const plansQ = useGetPlansQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>(undefined);
  const [search, setSearch] = useState('');

  const planCountByProduct = useMemo(() => {
    const map: Record<string, number> = {};
    for (const plan of plansQ.data ?? []) {
      map[plan.productId] = (map[plan.productId] ?? 0) + 1;
    }
    return map;
  }, [plansQ.data]);

  const filteredProducts = useMemo(() => {
    const all = productsQ.data ?? [];
    if (!search.trim()) return all;
    const q = search.toLowerCase();
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [productsQ.data, search]);

  const handleAdd = () => {
    setEditProduct(undefined);
    setDialogOpen(true);
  };

  const handleEdit = (product: Product) => {
    setEditProduct(product);
    setDialogOpen(true);
  };

  const isLoading = productsQ.isLoading || plansQ.isLoading;

  return (
    <>
      <PageHeader
        title="Products"
        description="Commercially independent products executed through ATS. Recruitment execution details are handled downstream — this catalogue is BM-facing only."
        actions={
          <Button onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add product
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search products…',
              width: 'w-[220px]',
            }}
            count={`${filteredProducts.length} ${filteredProducts.length === 1 ? 'product' : 'products'}`}
          />
        </CardContent>
      </Card>

      <Card className="mb-4 flex h-[calc(100vh-22rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Execution System</TableHead>
                <TableHead className="text-center">Funnel</TableHead>
                <TableHead>Plans</TableHead>
                <TableHead className="text-right">Active Subscribers</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={filteredProducts.length === 0}
          >
            {filteredProducts.map((product) => (
              <TableRow key={product.id}>
                <TableCell className="font-semibold whitespace-nowrap">
                  {product.name}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <div className="max-w-[240px] truncate">
                    {product.description}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {product.executionSystem}
                </TableCell>
                <TableCell className="text-center">
                  <Badge variant="info">Bundled</Badge>
                </TableCell>
                <TableCell>
                  {planCountByProduct[product.id] ?? 0} plans
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {product.activeSubscriberCount}
                </TableCell>
                <TableCell className="text-center">
                  <Badge
                    variant={product.status === 'active' ? 'success' : 'muted'}
                  >
                    {product.status.charAt(0).toUpperCase() +
                      product.status.slice(1)}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <TooltipProvider delayDuration={300}>
                    <div className="flex items-center justify-center gap-1">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => handleEdit(product)}
                          >
                            <Pencil className="h-5 w-5" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            asChild
                          >
                            <Link to={`/forms?productId=${product.id}`}>
                              <FileText className="h-5 w-5" />
                              <span className="sr-only">Forms</span>
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Forms</TooltipContent>
                      </Tooltip>
                    </div>
                  </TooltipProvider>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
      </Card>

      <p className="rounded-md border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
        Funnel is always bundled with any active product — never separately
        purchasable. See{' '}
        <Link to="/plans" className="font-semibold underline">
          Plans &amp; Pricing
        </Link>{' '}
        for tier pricing, or{' '}
        <Link to="/packages" className="font-semibold underline">
          Packages
        </Link>{' '}
        for pre-configured product bundles.
      </p>

      <CreateEditProductDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        product={editProduct}
      />
    </>
  );
}
