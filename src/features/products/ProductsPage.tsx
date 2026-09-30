import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { FileText, KeyRound, Plus, SquarePen } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { SortableTableRow } from '@/components/SortableTableRow';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { PaginationFooter } from '@/components/PaginationFooter';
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
import {
  useGetProductCategoriesQuery,
  useGetProductsListQuery,
  useReorderProductsMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Product } from '@/types/domain';

// Large enough that every realistic catalog (tens of products, not
// thousands) fits on one page by default — drag-reorder only makes sense
// across the complete, unfiltered list (see `canReorder` below), so this
// avoids the cross-page-boundary reordering problem entirely for the
// common case instead of solving it.
const REORDERABLE_PAGE_SIZE = 100;

export default function ProductsPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(REORDERABLE_PAGE_SIZE);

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
  const [reorderProducts] = useReorderProductsMutation();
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

  // Local mirror of the server order, reordered instantly on drop so the
  // row doesn't snap back while the mutation is in flight — resynced
  // whenever the server data changes underneath it (a fresh fetch, or the
  // background refetch this same reorder mutation triggers).
  const [orderedProducts, setOrderedProducts] = useState<Product[]>(filteredProducts);
  useEffect(() => {
    setOrderedProducts(filteredProducts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productsData]);

  // Reordering only makes sense against the complete, unfiltered catalog —
  // a search/status-narrowed subset's drag would only reassign sortOrder
  // to the visible rows (0..k-1), colliding with whatever the hidden rows
  // already have. Gated off (grip handles disabled) rather than hidden, so
  // it's discoverable that clearing filters re-enables it.
  const canReorder = search.trim() === '' && statusFilter === 'all';

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = orderedProducts.findIndex((p) => p.id === active.id);
    const newIndex = orderedProducts.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(orderedProducts, oldIndex, newIndex);
    setOrderedProducts(reordered);
    try {
      await reorderProducts({ ids: reordered.map((p) => p.id) }).unwrap();
    } catch {
      setOrderedProducts(filteredProducts);
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not save the new order.' }));
    }
  };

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
                <TableHead className="w-8" />
                <TableHead className="w-[30%]">Product Name</TableHead>
                <TableHead className="w-[22%]">Product Code</TableHead>
                <TableHead className="w-[17%]">Category</TableHead>
                <TableHead className="w-[14%] text-center">Status</TableHead>
                <TableHead className="w-[13%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={productsIsLoading}
            isEmpty={filteredProducts.length === 0}
            isError={productsIsError}
            errorState={<TableError entity="products" onRetry={productsRefetch} />}
            emptyState={<TableEmpty entity="products" filtered={search.trim() !== '' || statusFilter !== 'all'} onRetry={productsRefetch} />}
          >
            <DndContext
              sensors={dndSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={orderedProducts.map((p) => p.id)}
                strategy={verticalListSortingStrategy}
              >
            {orderedProducts.map((product) => (
              <SortableTableRow key={product.id} id={product.id} disabled={!canReorder}>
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
                      ? (categoryNameById.get(product.productCategoryId) ?? <EmptyValue />)
                      : <EmptyValue />}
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
              </SortableTableRow>
            ))}
              </SortableContext>
            </DndContext>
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
