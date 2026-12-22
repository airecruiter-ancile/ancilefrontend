import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  useCreateProductMutation,
  useGetDataRequirementsQuery,
  useGetFeaturesQuery,
  useGetProductCategoriesQuery,
  useUpdateProductMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { displayNameSchema } from '@/lib/validation';
import type { Product } from '@/types/domain';

const schema = z.object({
  name: displayNameSchema('Product name is required'),
  description: z.string().default(''),
  // Holds the category's numeric id as a string (native <select> values are
  // always strings) — '' represents "no category selected", now rejected:
  // every product must belong to a category.
  categoryId: z.string().min(1, 'Select a category'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type Values = z.infer<typeof schema>;

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: Product;
  /** View-only mode (2026-10-25) — used for a product with active
   * subscriptions, where Edit is disabled entirely (see ProductsPage's
   * `canEdit`) but staff still need to see its Name/Description/Category/
   * Status/Features/Data Requirements somewhere; "View credentials" only
   * shows the Product Key/Secret, not these. Every field renders disabled,
   * the footer is just Close, and onSubmit is never reachable (the form's
   * own submit button doesn't exist in this mode). */
  readOnly?: boolean;
}

export function CreateEditProductDialog({ open, onOpenChange, product, readOnly = false }: Props) {
  const dispatch = useAppDispatch();
  const [createProduct, { isLoading: isCreating }] = useCreateProductMutation();
  const [updateProduct, { isLoading: isUpdating }] = useUpdateProductMutation();
  const isLoading = isCreating || isUpdating;
  const isEdit = !!product;

  // Fetch features for this product when editing
  const featuresQ = useGetFeaturesQuery(product?.numericId ?? 0, {
    skip: !isEdit || !open || !product?.numericId,
  });

  const dataReqsQ = useGetDataRequirementsQuery(product?.numericId ?? 0, {
    skip: !isEdit || !open || !product?.numericId,
  });

  const categoriesQ = useGetProductCategoriesQuery(undefined, { skip: !open });
  const categories = categoriesQ.data ?? [];

  const {
    register,
    handleSubmit,
    reset,
    clearErrors,
    watch,
    formState: { errors, defaultValues },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '', categoryId: '', status: 'ACTIVE' },
  });

  useEffect(() => {
    if (open) {
      reset(
        product
          ? {
              name: product.name,
              description: product.description,
              categoryId:
                product.productCategoryId != null ? String(product.productCategoryId) : '',
              status: product.status === 'active' ? 'ACTIVE' : 'INACTIVE',
            }
          : { name: '', description: '', categoryId: '', status: 'ACTIVE' },
      );
      // Bug fix, found live 2026-10-25: opening Edit on a legacy product
      // with no category (from before Category became required) showed
      // "Select a category" immediately, before any submit attempt — this
      // dialog is one persistent instance toggled via `open`, not
      // remounted per-open, so `reset()` alone wasn't reliably clearing
      // `formState.errors` left over from elsewhere in the component's
      // lifetime. Explicit, deterministic clear on every open.
      clearErrors();
    }
  }, [open, product, reset, clearErrors]);

  const unchanged = isEdit && !hasChanges(defaultValues, watch());

  const onSubmit = async (values: Values) => {
    try {
      if (isEdit) {
        await updateProduct({
          backendId: product.backendId,
          name: values.name,
          description: values.description,
          status: values.status,
          productCategoryId: Number(values.categoryId),
        }).unwrap();
        // product.status_changed is a real-time notification event — when
        // the status actually changed, the global toast from
        // useNotificationSocket already confirms the save, so skip this
        // local one to avoid stacking two. A plain name/description edit
        // with no status change has no WS event at all, so it still needs
        // this local confirmation.
        const statusChanged = (values.status === 'ACTIVE' ? 'active' : 'inactive') !== product.status;
        if (!statusChanged) {
          dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" updated.` }));
        }
        onOpenChange(false);
      } else {
        const result = await createProduct({
          name: values.name,
          description: values.description,
          status: 'ACTIVE',
          productCategoryId: Number(values.categoryId),
        }).unwrap();
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Product "${result.product.name}" registered. Use the Details icon to view and copy credentials.`,
          }),
        );
        onOpenChange(false);
      }
    } catch (err) {
      const parsed = parseApiError(err, isEdit ? 'Could not update product.' : 'Could not create product.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const features = featuresQ.data ?? [];
  const dataReqs = dataReqsQ.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[calc(var(--vh)*90)] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            {readOnly ? 'Product Details' : isEdit ? 'Edit Product' : 'Register Product'}
          </DialogTitle>
        </DialogHeader>

        <form
          onSubmit={readOnly ? (e) => e.preventDefault() : handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* scrollable body */}
          <div className="min-h-0 flex-1 overflow-y-auto space-y-4 py-2 pl-1 pr-1">
            <section className="space-y-4">
              <div className="border-b pb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Product Details
                </h3>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-name">
                  Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="prod-name"
                  placeholder="e.g. AI Recruiter"
                  autoComplete="off"
                  disabled={readOnly}
                  {...register('name')}
                />
                {errors.name && (
                  <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
                )}
                {!isEdit && (
                  <p className="text-xs text-muted-foreground">
                    A product code and key will be auto-generated from the name.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-desc">Description</Label>
                <Textarea
                  id="prod-desc"
                  rows={5}
                  placeholder="Brief product description"
                  disabled={readOnly}
                  {...register('description')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-category">
                  Category <span className="text-destructive">*</span>
                </Label>
                <select
                  id="prod-category"
                  className={selectClass}
                  disabled={readOnly || categoriesQ.isLoading}
                  aria-invalid={!!errors.categoryId}
                  defaultValue=""
                  {...register('categoryId')}
                >
                  <option value="" disabled>
                    {categoriesQ.isLoading ? 'Loading…' : 'Select a category'}
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.productCategoryId}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {errors.categoryId && (
                  <p className="text-xs font-medium text-destructive">{errors.categoryId.message}</p>
                )}
              </div>

              {/* A new product is always registered Active (form default);
                  Active/Inactive can only be switched when editing. */}
              {isEdit ? (
                <div className="space-y-1.5">
                  <Label htmlFor="prod-status">Status</Label>
                  <select
                    id="prod-status"
                    className={selectClass}
                    disabled={readOnly}
                    {...register('status')}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              ) : null}
            </section>

            {/* Features + Data Requirements — edit mode, two collapsible card sections */}
            {isEdit && (
              <div className="space-y-3">
                {/* Features */}
                <div className="overflow-hidden rounded-md border">
                  <Accordion type="single" collapsible defaultValue="features">
                    <AccordionItem value="features" className="border-none">
                      <AccordionTrigger className="bg-muted/50 px-3 py-2.5 text-sm font-semibold hover:bg-muted/70">
                        <span className="flex items-center gap-2">
                          Features
                          {!featuresQ.isLoading && features.length > 0 && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              {features.length}
                            </span>
                          )}
                        </span>
                      </AccordionTrigger>
                      <AccordionContent className="p-0">
                        {featuresQ.isLoading ? (
                          <p className="px-3 py-3 text-xs text-muted-foreground">Loading…</p>
                        ) : features.length === 0 ? (
                          <p className="px-3 py-3 text-xs text-muted-foreground">No features defined for this product.</p>
                        ) : (
                          <div className="max-h-[150px] divide-y overflow-y-auto">
                            {features.map((f) => (
                              <div key={f.id} className="px-3 py-2.5">
                                <p className="text-sm font-medium">{f.name}</p>
                                {f.description && (
                                  <p className="mt-0.5 text-xs text-muted-foreground">{f.description}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </div>

                {/* Data Requirements */}
                <div className="overflow-hidden rounded-md border">
                  <Accordion type="single" collapsible defaultValue="data-requirements">
                    <AccordionItem value="data-requirements" className="border-none">
                      <AccordionTrigger className="bg-muted/50 px-3 py-2.5 text-sm font-semibold hover:bg-muted/70">
                        <span className="flex items-center gap-2">
                          Data Requirements
                          {!dataReqsQ.isLoading && dataReqs.length > 0 && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              {dataReqs.length}
                            </span>
                          )}
                        </span>
                      </AccordionTrigger>
                      <AccordionContent className="p-0">
                        {dataReqsQ.isLoading ? (
                          <p className="px-3 py-3 text-xs text-muted-foreground">Loading…</p>
                        ) : dataReqs.length === 0 ? (
                          <p className="px-3 py-3 text-xs text-muted-foreground">No data requirements defined for this product.</p>
                        ) : (
                          <div className="max-h-[150px] divide-y overflow-y-auto">
                            {dataReqs.map((d) => (
                              <div key={d.id} className="px-3 py-2.5">
                                <p className="text-sm font-medium">{d.name}</p>
                                {d.description && (
                                  <p className="mt-0.5 text-xs text-muted-foreground">{d.description}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </div>
              </div>
            )}

            {/* Read-only — set by Business Suite's own feature-sync webhook
                call (POST /products/features), not editable from here. */}
            {isEdit && product.syncEndpoint && (
              <div className="space-y-1.5">
                <Label htmlFor="prod-sync-endpoint">Sync Endpoint</Label>
                <Input
                  id="prod-sync-endpoint"
                  value={product.syncEndpoint}
                  readOnly
                  disabled
                />
              </div>
            )}
          </div>

          {/* footer — always visible */}
          <DialogFooter className="shrink-0 border-t pt-4">
            {readOnly ? (
              <Button type="button" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isLoading || unchanged}>
                  {isLoading ? 'Saving…' : isEdit ? 'Save Changes' : 'Register Product'}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
