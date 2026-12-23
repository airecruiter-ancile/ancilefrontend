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
import { EllipsisVertical, Eye, FileText, KeyRound, Plus, SquarePen } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAppDispatch } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { DataTable } from '@/components/DataTable';
import { EmptyValue } from '@/components/EmptyValue';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { ACTIVE_INACTIVE_OPTIONS, optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { SortableTableRow } from '@/components/SortableTableRow';
import { SyncWithStripeButton } from '@/components/SyncWithStripeButton';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
import { DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  TableCell,
  TableHead,
  TableRow,
} from '@/components/ui/table';
import { CreateEditProductDialog } from '@/features/products/CreateEditProductDialog';
import { ProductDetailsDialog } from '@/features/products/ProductDetailsDialog';
import {
  useGetProductCategoriesQuery,
  useGetProductsListQuery,
  useReorderProductsMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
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
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('custom');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'custom' ? undefined : sort;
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
  } = useGetProductsListQuery({
    search,
    status: statusFilter,
    productCategoryId: categoryFilter === 'all' ? undefined : Number(categoryFilter),
    sort: sortParam,
    page,
    pageSize,
  });
  const [reorderProducts] = useReorderProductsMutation();
  const { data: productCategories } = useGetProductCategoriesQuery();
  const categoryNameById = useMemo(
    () => new Map((productCategories ?? []).map((c) => [c.productCategoryId, c.name])),
    [productCategories],
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>(undefined);
  const [dialogReadOnly, setDialogReadOnly] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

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
  // Dragging only means something in the custom order, unfiltered.
  const canReorder = sort === 'custom' && search.trim() === '' && statusFilter === 'all';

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
    } catch (err) {
      setOrderedProducts(filteredProducts);
      const parsed = parseApiError(err, 'Could not save the new order.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const handleAdd = () => {
    setEditProduct(undefined);
    setDialogReadOnly(false);
    setDialogOpen(true);
  };

  const handleEdit = (product: Product) => {
    setEditProduct(product);
    setDialogReadOnly(false);
    setDialogOpen(true);
  };

  // A product with active subscriptions can't be Edited (see `canEdit`
  // below) — "View credentials" only shows the Product Key/Secret, not
  // Name/Description/Category/Status/Features/Data Requirements, so staff
  // had no way at all to see those for a locked product. Reuses the same
  // dialog in view-only mode rather than building a second one.
  const handleView = (product: Product) => {
    setEditProduct(product);
    setDialogReadOnly(true);
    setDialogOpen(true);
  };

  const categoryOptions = (productCategories ?? []).map((c) => ({
    value: String(c.productCategoryId),
    label: c.name,
  }));
  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('status', 'Status', statusFilter, ACTIVE_INACTIVE_OPTIONS, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
    ...optionChip('category', 'Category', categoryFilter, categoryOptions, () =>
      resetToFirstPage(setCategoryFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Products"
        description="Register and manage products. Each product receives a unique Key and Secret on registration."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Products' },
        ]}
        actions={
          <Button onClick={handleAdd}>
            <Plus className="h-4 w-4" aria-hidden />
            Add Product
          </Button>
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by product name or code',
              width: 'w-[260px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={statusFilter}
                  onChange={resetToFirstPage(setStatusFilter)}
                  options={ACTIVE_INACTIVE_OPTIONS}
                  allLabel="All Status"
                  ariaLabel="Status"
                  className="w-[140px]"
                />
                {/* Categories from GET product-categories/dropdown; the list filters server-side. */}
                <OptionsFilterSelect
                  value={categoryFilter}
                  onChange={resetToFirstPage(setCategoryFilter)}
                  options={categoryOptions}
                  allLabel="All Categories"
                  ariaLabel="Category"
                  className="w-[200px]"
                />
              </>
            }
            applied={appliedFilters}
            onReset={resetFilters}
          />
        </CardContent>
      </Card>

      <Card className="flex min-h-[420px] flex-1 flex-col">
        <ListCardHeader
          title="Product catalog"
          count={productsData?.total}
          noun="product"
          actions={<SyncWithStripeButton target="packages" />}
          sort={
            <SortSelect
              value={sort}
              onChange={resetToFirstPage(setSort)}
              options={['custom', ...NAMED_LIST_SORTS]}
            />
          }
        />
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          <DataTable
            stickyActions
            minWidthPx={1100}
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-8" />
                <TableHead className="w-[34%]">Product Name</TableHead>
                <TableHead className="w-[16%]">Product Code</TableHead>
                <TableHead className="w-[13%]">Category</TableHead>
                <TableHead className="w-[9%] text-center">Status</TableHead>
                {auditHeads('w-[10%]', { createdBy: false })}
                <TableHead className="w-[8%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={productsIsLoading}
            isEmpty={filteredProducts.length === 0}
            isError={productsIsError}
            errorState={<TableError entity="products" onRetry={productsRefetch} />}
            emptyState={<TableEmpty entity="products" filtered={search.trim() !== '' || statusFilter !== 'all'} onRetry={productsRefetch} />}
          >
            <DndContext
              // Its screen-reader text is a <div>: rendered in <body>, not inside <tbody>.
              accessibility={{ container: document.body }}
              sensors={dndSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={orderedProducts.map((p) => p.id)}
                strategy={verticalListSortingStrategy}
              >
            {orderedProducts.map((product) => {
              // Once a client has actually subscribed to a package this
              // product belongs to (INDIVIDUAL package anchored to it, or a
              // BUNDLED package that includes it), its own commercial terms
              // are locked — editing name/status/category here would drift
              // the catalog out of sync with what active subscribers are
              // actually billed for. Same guard/reasoning as PlansPage.tsx's
              // own canEdit for a Package, mirrored server-side in
              // ProductService.update().
              const canEdit = product.activeSubscriberCount === 0;

              return (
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

                {auditCells(product, { createdBy: false })}

                <TableCell className="text-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`${product.name} actions`}
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {canEdit ? (
                        <DropdownMenuItem onClick={() => handleEdit(product)}>
                          <SquarePen className="h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={() => handleView(product)}>
                          <Eye className="h-4 w-4" />
                          View details — has active subscriptions
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => setDetailProduct(product)}>
                        <KeyRound className="h-4 w-4" />
                        View credentials
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => navigate('/form-builder')}>
                        <FileText className="h-4 w-4" />
                        Manage forms
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </SortableTableRow>
              );
            })}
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
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <CreateEditProductDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        product={editProduct}
        readOnly={dialogReadOnly}
      />

      {detailProduct && (
        <ProductDetailsDialog
          open={!!detailProduct}
          onClose={() => setDetailProduct(null)}
          product={detailProduct}
        />
      )}
    </div>
  );
}
