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
import { Eye, EllipsisVertical, Plus, SquarePen, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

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
import { PackageStatusBadge } from '@/components/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
import {
  useGetPackagesListQuery,
  useGetPackageFilterOptionsQuery,
  useGetProductsQuery,
  useDeletePackageMutation,
  useReorderPackagesMutation,
} from '@/features/products/api';
import { useAppDispatch } from '@/app/hooks';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import { useDebounce } from '@/lib/useDebounce';
import type { Package } from '@/types/domain';

import { CreateEditPlanDialog } from './CreateEditPlanDialog';

// Every realistic package catalog fits comfortably on one page — see
// ProductsPage.tsx's own REORDERABLE_PAGE_SIZE for why this sidesteps the
// cross-page-boundary reordering problem entirely.
const REORDERABLE_PAGE_SIZE = 100;

function deriveBillingCycle(pkg: Package): React.ReactNode {
  const parts: string[] = [];
  if (pkg.pricing.some((p) => p.priceType === 'WEEKLY'  && p.priceValue > 0)) parts.push('Weekly');
  if (pkg.pricing.some((p) => p.priceType === 'MONTHLY' && p.priceValue > 0)) parts.push('Monthly');
  if (pkg.pricing.some((p) => p.priceType === 'YEARLY'  && p.priceValue > 0)) parts.push('Yearly');
  return parts.length > 0 ? parts.join(' / ') : <EmptyValue />;
}

export default function PlansPage() {
  const dispatch = useAppDispatch();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [packageCategoryFilter, setPackageCategoryFilter] = useState<string>('all');
  const [paymentPlanFilter, setPaymentPlanFilter] = useState<string>('all');
  const { data: filterOptions } = useGetPackageFilterOptionsQuery();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ListSort>('custom');
  // Only a non-default sort goes to the API — the default is the list's own order.
  const sortParam = sort === 'custom' ? undefined : sort;
  const [pageSize, setPageSize] = useState(REORDERABLE_PAGE_SIZE);
  const debouncedSearch = useDebounce(search, 350);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  // debouncedSearch changing is the actual re-query trigger (not raw
  // `search`) — reset back to page 1 whenever it settles on a new value.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const {
    data: packagesData,
    isLoading: pkgsLoading,
    isError,
    refetch,
  } = useGetPackagesListQuery({
    search: debouncedSearch || undefined,
    status: statusFilter,
    packageCategoryId: packageCategoryFilter === 'all' ? undefined : Number(packageCategoryFilter),
    paymentPlan: paymentPlanFilter === 'all' ? undefined : paymentPlanFilter,
    sort: sortParam,
    page,
    pageSize,
  });
  const packages = packagesData?.rows ?? [];
  const productsQ = useGetProductsQuery();
  const packageCategoriesQ = useGetPackageCategoriesDropdownQuery();
  const [deletePackage, deleteState] = useDeletePackageMutation();
  const [reorderPackages] = useReorderPackagesMutation();

  // Local mirror reordered instantly on drop, resynced whenever the server
  // data changes underneath it — see ProductsPage.tsx's own
  // orderedProducts for the full reasoning.
  const [orderedPackages, setOrderedPackages] = useState<Package[]>(packages);
  useEffect(() => {
    setOrderedPackages(packages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packagesData]);

  // Dragging only means something in the custom order, unfiltered.
  const canReorder =
    sort === 'custom' &&
    debouncedSearch.trim() === '' &&
    statusFilter === 'all' &&
    packageCategoryFilter === 'all';

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = orderedPackages.findIndex((p) => p.id === active.id);
    const newIndex = orderedPackages.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(orderedPackages, oldIndex, newIndex);
    setOrderedPackages(reordered);
    try {
      await reorderPackages({ ids: reordered.map((p) => p.id) }).unwrap();
    } catch {
      setOrderedPackages(packages);
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not save the new order.' }));
    }
  };

  const isLoading = pkgsLoading || productsQ.isLoading;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<Package | null>(null);
  const [viewingPkg, setViewingPkg] = useState<Package | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Package | null>(null);

  const productNameByUuid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of productsQ.data ?? []) {
      map[p.backendId] = p.name;
    }
    return map;
  }, [productsQ.data]);

  const packageCategoryById = useMemo(() => {
    const map: Record<number, { name: string; isPrimary: boolean }> = {};
    for (const c of packageCategoriesQ.data ?? []) {
      map[c.packageCategoryId] = { name: c.name, isPrimary: c.isPrimary };
    }
    return map;
  }, [packageCategoriesQ.data]);

  const handleEdit = (pkg: Package) => {
    setEditingPkg(pkg);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingPkg(null);
  };

  const handleCloseViewDialog = () => {
    setViewingPkg(null);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deletePackage({ id: confirmDelete.id, hard: false }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `"${confirmDelete.name}" has been deleted.` }));
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      if (status === 409) {
        dispatch(toastPushed({ variant: 'destructive', message: 'Cannot deactivate — package has active subscriptions.' }));
      } else {
        dispatch(toastPushed({ variant: 'destructive', message: 'Failed to deactivate package. Please try again.' }));
      }
    } finally {
      setConfirmDelete(null);
    }
  };

  const packageCategoryOptions = filterOptions?.packageCategories.map((c) => ({
    value: String(c.id),
    label: c.name,
  }));
  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => setSearch('')),
    ...optionChip('status', 'Status', statusFilter, ACTIVE_INACTIVE_OPTIONS, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
    ...optionChip('category', 'Package Category', packageCategoryFilter, packageCategoryOptions, () =>
      resetToFirstPage(setPackageCategoryFilter)('all'),
    ),
    ...optionChip('plan', 'Payment Plan', paymentPlanFilter, filterOptions?.paymentPlans, () =>
      resetToFirstPage(setPaymentPlanFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPackageCategoryFilter('all');
    setPaymentPlanFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Packages"
        description="Commercial bundles combining multiple products at a unified price and usage entitlement."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Packages' },
        ]}
        actions={
          <Button onClick={() => { setEditingPkg(null); setDialogOpen(true); }}>
            <Plus className="h-4 w-4" />
            Create Package
          </Button>
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: setSearch,
              placeholder: 'Search by package or product name',
              width: 'w-[280px]',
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
                <OptionsFilterSelect
                  value={packageCategoryFilter}
                  onChange={resetToFirstPage(setPackageCategoryFilter)}
                  options={packageCategoryOptions}
                  allLabel="All Package Categories"
                  ariaLabel="Package Category"
                  className="w-[220px]"
                />
                <OptionsFilterSelect
                  value={paymentPlanFilter}
                  onChange={resetToFirstPage(setPaymentPlanFilter)}
                  options={filterOptions?.paymentPlans}
                  allLabel="All Payment Plans"
                  ariaLabel="Payment Plan"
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
          title="Package catalog"
          count={packagesData?.total}
          noun="package"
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
            minWidthPx={1400}
            // A floor width: on a narrow window / high browser zoom the table
            // scrolls sideways instead of squeezing columns into each other.
            className="min-w-[1180px] table-fixed"
            header={
              <TableRow>
                <TableHead className="w-10" />
                <TableHead className="w-[21%]">Package name</TableHead>
                <TableHead className="w-[14%]">Products</TableHead>
                <TableHead className="w-[11%]">Package Category</TableHead>
                <TableHead className="w-[7%] text-center">Payment Plan</TableHead>
                <TableHead className="w-[6%] text-center">Weekly</TableHead>
                <TableHead className="w-[6%] text-center">Monthly</TableHead>
                <TableHead className="w-[6%] text-center">Yearly</TableHead>
                <TableHead className="w-[7%] text-center">Status</TableHead>
                {auditHeads('w-[8%]', { createdBy: false })}
                <TableHead className="w-[6%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={packages.length === 0}
            isError={isError}
            errorState={<TableError entity="packages" onRetry={refetch} />}
            emptyState={
              <TableEmpty
                entity="packages"
                filtered={!!debouncedSearch || statusFilter !== 'all' || packageCategoryFilter !== 'all'}
                onRetry={refetch}
              />
            }
          >
            <DndContext
              // Its screen-reader text is a <div>: rendered in <body>, not inside <tbody>.
              accessibility={{ container: document.body }}
              sensors={dndSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={orderedPackages.map((p) => p.id)}
                strategy={verticalListSortingStrategy}
              >
            {orderedPackages.map((pkg) => {
              const canDelete = pkg.activeSubscriptions === 0;
              // Once a client has actually subscribed to this package, its
              // commercial terms are locked — editing price/products here
              // would archive the Stripe Prices those live subscriptions
              // still reference (PackageService.update()'s own pricing-edit
              // path), leaving the package's own listing showing a new
              // price while existing subscribers keep billing at the old
              // one. Same guard/reasoning as canDelete above, mirrored
              // server-side.
              // Archived packages are excluded too — the Edit dialog's own
              // Status dropdown no longer offers "Archived" as a selectable
              // option (staff can no longer manually archive a package from
              // there; archiving only ever happens via Delete), so reopening
              // Edit on one that's already archived would show a blank/
              // unselected status with no valid option to save it back to.
              // Frontend-only gate — PackageService.update() itself has no
              // matching server-side check, same as before this change.
              const canEdit = pkg.activeSubscriptions === 0 && pkg.status !== 'archived';

              return (
                <SortableTableRow
                  key={pkg.id}
                  id={pkg.id}
                  disabled={!canReorder}
                >
                  <TableCell className="font-medium">
                    <div className="break-words">{pkg.name}</div>
                    {/* Codes have no spaces (ROUTE_DRIVER_STAFFING_ECONOMIC) —
                        allowed to break anywhere so they stay in this column. */}
                    <div className="mt-0.5 text-xs font-normal text-muted-foreground [overflow-wrap:anywhere]">
                      {pkg.code}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-0 flex-col items-start gap-1.5">
                      {pkg.products.length === 0
                        ? <EmptyValue />
                        : pkg.products.map((pp) => (
                          <Badge
                            key={pp.productId}
                            variant={pp.isRequired ? 'info' : 'secondary'}
                            className="w-fit max-w-full whitespace-normal text-left text-xs font-normal leading-snug [overflow-wrap:anywhere]"
                          >
                            {productNameByUuid[pp.productId] ?? pp.productId}
                            {pp.isRequired ? ' · Main' : ' · Add-on'}
                          </Badge>
                        ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {pkg.packageCategoryId != null && packageCategoryById[pkg.packageCategoryId] ? (
                      <div className="space-y-1">
                        <div className="break-words">{packageCategoryById[pkg.packageCategoryId]!.name}</div>
                        <Badge
                          variant={packageCategoryById[pkg.packageCategoryId]!.isPrimary ? 'info' : 'muted'}
                          className="text-[10px]"
                        >
                          {packageCategoryById[pkg.packageCategoryId]!.isPrimary ? 'Main Package' : 'Add-on Package'}
                        </Badge>
                      </div>
                    ) : (
                      <EmptyValue />
                    )}
                  </TableCell>
                  <TableCell className="text-center text-sm">
                    {deriveBillingCycle(pkg)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'WEEKLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/wk` : <EmptyValue />; })()}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'MONTHLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/mo` : <EmptyValue />; })()}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'YEARLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/yr` : <EmptyValue />; })()}
                  </TableCell>
                  <TableCell className="text-center">
                    <PackageStatusBadge status={pkg.status} />
                  </TableCell>
                  {auditCells(pkg, { createdBy: false })}
                  <TableCell className="text-center">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-label={`${pkg.name} actions`}
                        >
                          <EllipsisVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canEdit ? (
                          <DropdownMenuItem onClick={() => handleEdit(pkg)}>
                            <SquarePen className="h-4 w-4" />
                            Edit
                          </DropdownMenuItem>
                        ) : (
                          // Edit is blocked (active subscriptions, or already
                          // archived — see canEdit's own doc comment above),
                          // but staff still need a way to see this package's
                          // full configuration — a disabled, unreachable menu
                          // item was a dead end with no path to its details
                          // at all. View opens the identical dialog in a
                          // read-only mode instead of just explaining why
                          // Edit isn't offered.
                          <DropdownMenuItem onClick={() => setViewingPkg(pkg)}>
                            <Eye className="h-4 w-4" />
                            View
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                          disabled={!canDelete || pkg.status === 'archived'}
                          onClick={() => setConfirmDelete(pkg)}
                        >
                          <Trash2 className="h-4 w-4" />
                          {!canDelete
                            ? 'Cannot delete — has active subscriptions'
                            : pkg.status === 'archived'
                              ? 'Already archived'
                              : 'Delete'}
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
        {!isLoading && !isError && packagesData && packages.length > 0 ? (
          <PaginationFooter
            page={packagesData.page}
            totalPages={packagesData.totalPages}
            total={packagesData.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      {editingPkg ? (
        <CreateEditPlanDialog
          open={dialogOpen}
          onClose={handleCloseDialog}
          mode="edit"
          pkg={editingPkg}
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

      {viewingPkg && (
        <CreateEditPlanDialog
          open={!!viewingPkg}
          onClose={handleCloseViewDialog}
          mode="edit"
          pkg={viewingPkg}
          products={productsQ.data ?? []}
          readOnly
        />
      )}

      <Dialog open={!!confirmDelete} onOpenChange={(o) => { if (!o) setConfirmDelete(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete package</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-foreground">{confirmDelete?.name}</span>?
            This sets the status to Inactive. Existing subscriptions are unaffected.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteState.isLoading}
            >
              {deleteState.isLoading ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
