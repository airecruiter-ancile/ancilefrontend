import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { DataTable } from '@/components/DataTable';
import { FilterBar } from '@/components/FilterBar';
import { TableEmpty, TableError } from '@/components/TableStates';
import { PageHeader } from '@/components/PageHeader';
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
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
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
import {
  useGetPackagesQuery,
  useGetProductsQuery,
  useDeletePackageMutation,
} from '@/features/products/api';
import { useAppDispatch } from '@/app/hooks';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import type { Package } from '@/types/domain';

import { CreateEditPlanDialog } from './CreateEditPlanDialog';

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function deriveBillingCycle(pkg: Package): string {
  const parts: string[] = [];
  if (pkg.pricing.some((p) => p.priceType === 'WEEKLY'  && p.priceValue > 0)) parts.push('Weekly');
  if (pkg.pricing.some((p) => p.priceType === 'MONTHLY' && p.priceValue > 0)) parts.push('Monthly');
  if (pkg.pricing.some((p) => p.priceType === 'YEARLY'  && p.priceValue > 0)) parts.push('Yearly');
  return parts.length > 0 ? parts.join(' / ') : '—';
}

export default function PlansPage() {
  const dispatch = useAppDispatch();

  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const debouncedSearch = useDebounce(search, 350);

  const { data: packages = [], isLoading: pkgsLoading, isError, refetch } = useGetPackagesQuery({
    search: debouncedSearch || undefined,
    include_inactive: showInactive || undefined,
  });
  const productsQ = useGetProductsQuery();
  const [deletePackage, deleteState] = useDeletePackageMutation();

  const isLoading = pkgsLoading || productsQ.isLoading;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<Package | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Package | null>(null);

  const productNameByUuid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of productsQ.data ?? []) {
      map[p.backendId] = p.name;
    }
    return map;
  }, [productsQ.data]);

  const handleEdit = (pkg: Package) => {
    setEditingPkg(pkg);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingPkg(null);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deletePackage({ id: confirmDelete.id, hard: false }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `"${confirmDelete.name}" has been deactivated.` }));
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

  return (
    <>
      <PageHeader
        title="Packages"
        description="Commercial bundles combining multiple products at a unified price and usage entitlement."
        breadcrumbs={[
          { label: 'Dashboard', href: '/' },
          { label: 'Packages' },
        ]}
        actions={
          <Button onClick={() => { setEditingPkg(null); setDialogOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" />
            Create Package
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <FilterBar
            filters={
              <>
                <div className="w-64">
                  <Input
                    placeholder="Search packages…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="show-inactive"
                    checked={showInactive}
                    onCheckedChange={setShowInactive}
                  />
                  <Label htmlFor="show-inactive" className="text-sm font-normal cursor-pointer">
                    Show inactive
                  </Label>
                </div>
              </>
            }
            count={`${packages.length} package${packages.length === 1 ? '' : 's'}`}
          />
        </CardContent>
      </Card>

      <Card className="flex h-[calc(100vh-20rem)] flex-col">
        <CardContent className="flex-1 overflow-hidden p-0">
          <DataTable
            header={
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Products</TableHead>
                <TableHead className="text-center">Payment Plan</TableHead>
                <TableHead className="text-center">Weekly</TableHead>
                <TableHead className="text-center">Monthly</TableHead>
                <TableHead className="text-center">Yearly</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            }
            isLoading={isLoading}
            isEmpty={packages.length === 0}
            isError={isError}
            errorState={<TableError entity="packages" onRetry={refetch} />}
            emptyState={
              <TableEmpty
                entity="packages"
                filtered={!!debouncedSearch}
                onRetry={refetch}
              />
            }
          >
            {packages.map((pkg) => {
              const productNames = pkg.products.map((pp) =>
                productNameByUuid[pp.productId] ?? pp.productId,
              );
              const isInactive = pkg.status !== 'active';
              const canDelete = pkg.activeSubscriptions === 0;

              return (
                <TableRow
                  key={pkg.id}
                  className={isInactive ? 'opacity-50' : undefined}
                >
                  <TableCell className="font-medium">{pkg.name}</TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      {productNames.length === 0
                        ? <span className="text-muted-foreground">—</span>
                        : productNames.map((name) => (
                          <Badge key={name} variant="secondary" className="text-xs font-normal w-fit">
                            {name}
                          </Badge>
                        ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-center text-sm">
                    {deriveBillingCycle(pkg)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'WEEKLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/wk` : '—'; })()}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'MONTHLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/mo` : '—'; })()}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-sm">
                    {(() => { const v = pkg.pricing.find((p) => p.priceType === 'YEARLY')?.priceValue ?? 0; return v > 0 ? `${formatCurrency(v)}/yr` : '—'; })()}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant={
                        pkg.status === 'active'
                          ? 'success'
                          : pkg.status === 'archived'
                          ? 'destructive'
                          : 'muted'
                      }
                    >
                      {pkg.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {new Date(pkg.createdAt).toLocaleDateString('en-US', {
                      month: 'short', day: 'numeric', year: 'numeric',
                    })}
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
                              onClick={() => handleEdit(pkg)}
                            >
                              <Pencil className="h-4 w-4" />
                              <span className="sr-only">Edit</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Edit</TooltipContent>
                        </Tooltip>
                      </TooltipProvider>

                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => setConfirmDelete(pkg)}
                                disabled={!canDelete || pkg.status === 'archived'}
                              >
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">Delete</span>
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {!canDelete
                              ? 'Cannot delete — has active subscriptions'
                              : pkg.status === 'archived'
                              ? 'Already archived'
                              : 'Delete'}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </DataTable>
        </CardContent>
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
    </>
  );
}
