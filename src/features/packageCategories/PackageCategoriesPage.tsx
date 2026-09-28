import { Plus, SquarePen, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { DEFAULT_PAGE_SIZE, PaginationFooter } from '@/components/PaginationFooter';
import { TableEmpty, TableError } from '@/components/TableStates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { TableCell, TableHead, TableRow } from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { CreateEditPackageCategoryDialog } from '@/features/packageCategories/CreateEditPackageCategoryDialog';
import {
  useDeletePackageCategoryMutation,
  useGetPackageCategoriesQuery,
} from '@/features/packageCategories/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import type { PackageCategory } from '@/types/domain';

export default function PackageCategoriesPage() {
  const dispatch = useAppDispatch();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resetToFirstPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const {
    data: categoriesData,
    isLoading,
    isError,
    refetch,
  } = useGetPackageCategoriesQuery({ search, page, pageSize });
  const [deleteCategory] = useDeletePackageCategoryMutation();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editCategory, setEditCategory] = useState<PackageCategory | undefined>(undefined);

  const categories = categoriesData?.rows ?? [];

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

  return (
    <>
      <PageHeader
        title="Package Categories"
        description="Organize packages into categories."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Package Categories' },
        ]}
        actions={
          <Button onClick={handleAdd}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add Package Category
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
            count={`${categoriesData?.total ?? categories.length} ${(categoriesData?.total ?? categories.length) === 1 ? 'category' : 'categories'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            className="table-fixed"
            header={
              <TableRow>
                <TableHead className="w-[35%]">Name</TableHead>
                <TableHead className="w-[25%]">Code</TableHead>
                <TableHead className="w-[15%] text-center">Primary</TableHead>
                <TableHead className="w-[13%] text-center">Status</TableHead>
                <TableHead className="w-[12%] text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={categories.length === 0}
            isError={isError}
            errorState={<TableError entity="package categories" onRetry={refetch} />}
            emptyState={
              <TableEmpty
                entity="package categories"
                filtered={search.trim() !== ''}
                onRetry={refetch}
              />
            }
          >
            {categories.map((category) => (
              <TableRow key={category.id}>
                <TableCell>
                  <div className="font-semibold">{category.name}</div>
                </TableCell>

                <TableCell>
                  <div className="text-sm text-muted-foreground">{category.code}</div>
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={category.isPrimary ? 'info' : 'muted'}>
                    {category.isPrimary ? 'Primary' : 'Secondary'}
                  </Badge>
                </TableCell>

                <TableCell className="text-center">
                  <Badge variant={category.isActive ? 'success' : 'muted'}>
                    {category.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>

                <TableCell className="text-center">
                  <div className="flex items-center justify-center gap-1">
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => handleEdit(category)}
                          >
                            <SquarePen className="h-4 w-4" />
                            <span className="sr-only">Edit</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit category</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => handleDelete(category)}
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">Delete</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete category</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableCell>
              </TableRow>
            ))}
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
        ) : null}
      </Card>

      <CreateEditPackageCategoryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        category={editCategory}
      />
    </>
  );
}
