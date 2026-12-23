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
import { EllipsisVertical, Plus, SquarePen, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { auditCells, auditHeads } from '@/components/AuditColumns';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { ListCardHeader } from '@/components/ListCardHeader';
import { optionChip, textChip, type AppliedFilter } from '@/lib/appliedFilters';
import { OptionsFilterSelect } from '@/components/OptionsFilterSelect';
import { type ListSort, NAMED_LIST_SORTS, SortSelect } from '@/components/SortSelect';
import { PageHeader } from '@/components/PageHeader';
import { DisabledPaginationFooter, PaginationFooter } from '@/components/PaginationFooter';
import { SortableTableRow } from '@/components/SortableTableRow';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import { CreateEditPackageCategoryDialog } from '@/features/packageCategories/CreateEditPackageCategoryDialog';
import {
  useDeletePackageCategoryMutation,
  useGetPackageCategoriesQuery,
  useGetPackageCategoryFilterOptionsQuery,
  useReorderPackageCategoriesMutation,
} from '@/features/packageCategories/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import type { PackageCategory } from '@/types/domain';

// Every realistic catalog of categories fits comfortably on one page —
// see ProductsPage.tsx's own REORDERABLE_PAGE_SIZE for why this sidesteps
// the cross-page-boundary reordering problem entirely.
const REORDERABLE_PAGE_SIZE = 100;

export default function PackageCategoriesPage() {
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  // 'all', or a Category Type option's `isPrimary` value as text ('true' / 'false').
  const [categoryTypeFilter, setCategoryTypeFilter] = useState<string>('all');
  // 'all', or a Status option's `isActive` value as text ('true' / 'false').
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { data: filterOptions } = useGetPackageCategoryFilterOptionsQuery();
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
    data: categoriesData,
    isLoading,
    isError,
    refetch,
  } = useGetPackageCategoriesQuery({
    search,
    isPrimary: categoryTypeFilter === 'all' ? undefined : categoryTypeFilter === 'true',
    isActive: statusFilter === 'all' ? undefined : statusFilter === 'true',
    sort: sortParam,
    page,
    pageSize,
  });
  const [deleteCategory] = useDeletePackageCategoryMutation();
  const [reorderCategories] = useReorderPackageCategoriesMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editCategory, setEditCategory] = useState<PackageCategory | undefined>(undefined);

  const categories = categoriesData?.rows ?? [];

  // Local mirror reordered instantly on drop, resynced whenever the server
  // data changes underneath it — see ProductsPage.tsx's own
  // orderedProducts for the full reasoning.
  const [orderedCategories, setOrderedCategories] = useState<PackageCategory[]>(categories);
  useEffect(() => {
    setOrderedCategories(categories);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoriesData]);

  // Dragging only means something in the custom order, unfiltered.
  const canReorder = sort === 'custom' && search.trim() === '' && categoryTypeFilter === 'all';

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = orderedCategories.findIndex((c) => c.id === active.id);
    const newIndex = orderedCategories.findIndex((c) => c.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(orderedCategories, oldIndex, newIndex);
    setOrderedCategories(reordered);
    try {
      await reorderCategories({ ids: reordered.map((c) => c.id) }).unwrap();
    } catch {
      setOrderedCategories(categories);
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not save the new order.' }));
    }
  };

  const handleAdd = () => {
    setEditCategory(undefined);
    setDialogOpen(true);
  };

  const handleEdit = (category: PackageCategory) => {
    setEditCategory(category);
    setDialogOpen(true);
  };

  const handleDelete = async (category: PackageCategory) => {
    try {
      await deleteCategory(category.id).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: `Package category "${category.name}" deleted.` }),
      );
    } catch (err) {
      const { message } = parseApiError(err, 'Could not delete package category.');
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  const categoryTypeOptions = filterOptions?.categoryTypes.map((t) => ({
    value: String(t.value),
    label: t.label,
  }));
  const statusOptions = filterOptions?.statuses.map((t) => ({
    value: String(t.value),
    label: t.label,
  }));
  const appliedFilters: AppliedFilter[] = [
    ...textChip('search', 'Search', search, () => resetToFirstPage(setSearch)('')),
    ...optionChip('type', 'Category Type', categoryTypeFilter, categoryTypeOptions, () =>
      resetToFirstPage(setCategoryTypeFilter)('all'),
    ),
    ...optionChip('status', 'Status', statusFilter, statusOptions, () =>
      resetToFirstPage(setStatusFilter)('all'),
    ),
  ];
  const resetFilters = () => {
    setSearch('');
    setCategoryTypeFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Package Categories"
        description="Organize packages into categories."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Package Categories' },
        ]}
        actions={
          <Button onClick={handleAdd}>
            <Plus className="h-4 w-4" aria-hidden />
            Add Package Category
          </Button>
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="p-4">
          <FilterBar
            search={{
              value: search,
              onChange: resetToFirstPage(setSearch),
              placeholder: 'Search by package category name',
              width: 'w-[320px]',
            }}
            filters={
              <>
                <OptionsFilterSelect
                  value={categoryTypeFilter}
                  onChange={resetToFirstPage(setCategoryTypeFilter)}
                  options={categoryTypeOptions}
                  allLabel="All Types"
                  ariaLabel="Category Type"
                  className="w-[180px]"
                />
                <OptionsFilterSelect
                  value={statusFilter}
                  onChange={resetToFirstPage(setStatusFilter)}
                  options={statusOptions}
                  allLabel="All Status"
                  ariaLabel="Status"
                  className="w-[150px]"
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
          title="Package categories"
          count={categoriesData?.total}
          noun="category"
          plural="categories"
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
                <TableHead className="w-[35%]">Package category name</TableHead>
                <TableHead className="w-[15%]">Code</TableHead>
                <TableHead className="w-[12%] text-center">Category type</TableHead>
                <TableHead className="w-[10%] text-center">Status</TableHead>
                {auditHeads('w-[10%]', { createdBy: false })}
                <TableHead className="w-[8%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={categories.length === 0}
            isError={isError}
            errorState={<TableError entity="package categories" onRetry={refetch} />}
            emptyState={
              <TableEmpty
                entity="package categories"
                filtered={search.trim() !== '' || categoryTypeFilter !== 'all'}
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
                items={orderedCategories.map((c) => c.id)}
                strategy={verticalListSortingStrategy}
              >
            {orderedCategories.map((category) => (
              <SortableTableRow key={category.id} id={category.id} disabled={!canReorder}>
                <TableCell>
                  <div className="font-semibold">{category.name}</div>
                </TableCell>

                <TableCell>
                  <div className="text-sm text-muted-foreground">{category.code}</div>
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={category.isPrimary ? 'info' : 'muted'}>
                    {category.isPrimary ? 'Main Package' : 'Add-on Package'}
                  </Badge>
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={category.isActive ? 'success' : 'muted'}>
                    {category.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>

                {auditCells(category, { createdBy: false })}

                <TableCell className="text-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label={`${category.name} actions`}
                      >
                        <EllipsisVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleEdit(category)}>
                        <SquarePen className="h-4 w-4" />
                        Edit category
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onClick={() => handleDelete(category)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete category
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </SortableTableRow>
            ))}
              </SortableContext>
            </DndContext>
          </DataTable>
        </CardContent>
        {!isLoading && !isError && categoriesData && categories.length > 0 ? (
          <PaginationFooter
            page={categoriesData.page}
            totalPages={categoriesData.totalPages}
            total={categoriesData.total}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={resetToFirstPage(setPageSize)}
          />
        ) : (
          <DisabledPaginationFooter pageSize={pageSize} />
        )}
      </Card>

      <CreateEditPackageCategoryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        category={editCategory}
      />
    </div>
  );
}
