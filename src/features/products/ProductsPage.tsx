import { FileText, KeyRound, Plus, SquarePen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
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
import { CreateEditProductDialog } from '@/features/products/CreateEditProductDialog';
import { ProductDetailsDialog } from '@/features/products/ProductDetailsDialog';
import { useGetProductCategoriesQuery, useGetProductsListQuery } from '@/features/products/api';
import type { Product } from '@/types/domain';

export default function ProductsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const {
    data: productsData,
    isLoading: productsIsLoading,
    isError: productsIsError,
    refetch: productsRefetch,
  } = useGetProductsListQuery({ search, status: statusFilter, page, pageSize });
  const { data: productCategories } = useGetProductCategoriesQuery();
  const categoryNameById = useMemo(
    () => new Map((productCategories ?? []).map((c) => [c.productCategoryId, c.name])),
    [productCategories],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>(undefined);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  // Radix Tooltip only closes on the pointer actually leaving the trigger's
  // rect — clicking a button that then opens a Dialog on top doesn't move
  // the pointer, so the tooltip stays open and (correctly, so it can render
  // above a Select/Dropdown nested inside a Dialog) sits at a higher
  // z-index than the Dialog overlay, poking through above it. Controlling
  // these and forcing them closed on click fixes that specific case.
  // Keyed by product id (not a single shared boolean) — one boolean shared
  // across every row's Tooltip would open ALL rows' tooltips together the
  // moment any one of them opens, since they'd all read the same state.
  const [editTooltipProductId, setEditTooltipProductId] = useState<string | null>(null);
  const [credentialsTooltipProductId, setCredentialsTooltipProductId] = useState<string | null>(
    null,
  );

  const filteredProducts = productsData?.rows ?? [];

  const handleAdd = () => {
    setEditProduct(undefined);
    setDialogOpen(true);
  };

  const handleEdit = (product: Product) => {
    setEditProduct(product);
    setDialogOpen(true);
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="Register and manage products. Each product receives a unique Key and Secret on registration."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Products' },
        ]}
        actions={
          <Button onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add Product
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by name, code…',
              width: 'w-[260px]',
            }}
            filters={
              <Select
                value={statusFilter}
                onValueChange={resetToFirstPage((v: string) => setStatusFilter(v as 'all' | 'active' | 'inactive'))}
              >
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
            count={`${productsData?.total ?? filteredProducts.length} ${(productsData?.total ?? filteredProducts.length) === 1 ? 'product' : 'products'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[32%]">Product Name</TableHead>
                <TableHead className="w-[24%]">Product Code</TableHead>
                <TableHead className="w-[18%]">Category</TableHead>
                <TableHead className="w-[15%] text-center">Status</TableHead>
                <TableHead className="w-[11%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={productsIsLoading}
            isEmpty={filteredProducts.length === 0}
            isError={productsIsError}
            errorState={<TableError entity="products" onRetry={productsRefetch} />}
            emptyState={<TableEmpty entity="products" filtered={search.trim() !== '' || statusFilter !== 'all'} onRetry={productsRefetch} />}
          >
            {filteredProducts.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted text-xs font-bold text-muted-foreground">
                      {product.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-semibold">{product.name}</div>
                      {product.description && (
                        <div className="text-xs text-muted-foreground">
                          {product.description}
                        </div>
                      )}
                    </div>
                  </div>
                </TableCell>

                <TableCell>
                  <div className="text-sm text-muted-foreground">
                    {product.productCode
                      .split('_')
                      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                      .join(' ')}
                  </div>
                </TableCell>

                <TableCell>
                  <div className="text-sm text-muted-foreground">
                    {product.productCategoryId != null
                      ? (categoryNameById.get(product.productCategoryId) ?? '—')
                      : '—'}
                  </div>
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={product.status === 'active' ? 'success' : 'muted'}>
                    {product.status.charAt(0).toUpperCase() + product.status.slice(1)}
                  </Badge>
                </TableCell>

                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-1">
                    <TooltipProvider delayDuration={300}>
                      <Tooltip
                        open={editTooltipProductId === product.id}
                        onOpenChange={(o) => setEditTooltipProductId(o ? product.id : null)}
                      >
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => {
                              setEditTooltipProductId(null);
                              handleEdit(product);
                            }}
                          >
                            <SquarePen className="h-4 w-4" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit product</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider delayDuration={300}>
                      <Tooltip
                        open={credentialsTooltipProductId === product.id}
                        onOpenChange={(o) => setCredentialsTooltipProductId(o ? product.id : null)}
                      >
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => {
                              setCredentialsTooltipProductId(null);
                              setDetailProduct(product);
                            }}
                          >
                            <KeyRound className="h-4 w-4" />
                            <span className="sr-only">Credentials</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>View credentials</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => navigate('/form-builder')}
                          >
                            <FileText className="h-4 w-4" />
                            <span className="sr-only">Forms</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Manage forms</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </DataTable>
        </CardContent>
        {!productsIsLoading && !productsIsError && productsData && filteredProducts.length > 0 ? (
          <PaginationFooter
            page={productsData.page}
            totalPages={productsData.totalPages}
            total={productsData.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : null}
      </Card>

      <CreateEditProductDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        product={editProduct}
      />

      {detailProduct && (
        <ProductDetailsDialog
          open={!!detailProduct}
          onClose={() => setDetailProduct(null)}
          product={detailProduct}
        />
      )}
    </>
  );
}
