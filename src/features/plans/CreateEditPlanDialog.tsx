import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  useCreatePackageMutation,
  useUpdatePackageMutation,
  useGetFeaturesForProductsQuery,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Feature, Package, PackageProduct, Product } from '@/types/domain';

// ---- Helpers ---------------------------------------------------------------

const optionalNum = z.preprocess(
  (v) => (v === '' || v === undefined || v === null ? undefined : Number(v)),
  z.number().min(0).optional(),
);

// ---- Schemas ---------------------------------------------------------------

const productRowSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  featureIds: z.array(z.string()),
});

const baseSchema = z.object({
  name: z.string().min(2, 'Package name must be at least 2 characters'),
  description: z.string().optional(),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL', 'BOTH']),
  monthlyPrice: optionalNum,
  annualPrice: optionalNum,
  products: z.array(productRowSchema).min(1, 'At least one product is required'),
  metricName: z.string().optional(),
  limitPerMonth: optionalNum,
  overagePolicy: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
}).superRefine((d, ctx) => {
  if ((d.billingCycle === 'MONTHLY' || d.billingCycle === 'BOTH') && d.monthlyPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['monthlyPrice'], message: 'Monthly price is required' });
  }
  if ((d.billingCycle === 'ANNUAL' || d.billingCycle === 'BOTH') && d.annualPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['annualPrice'], message: 'Annual price is required' });
  }
});

type FormValues = z.infer<typeof baseSchema>;

// ---- Props -----------------------------------------------------------------

interface CreateMode {
  mode: 'create';
  pkg?: undefined;
  products: Product[];
}

interface EditMode {
  mode: 'edit';
  pkg: Package;
  products: Product[];
}

type Props = (CreateMode | EditMode) & { open: boolean; onClose: () => void };

// ---- Constants -------------------------------------------------------------

const OVERAGE_OPTIONS = [
  { value: 'notify_80_block_100', label: 'Notify at 80%, block at 100%' },
  { value: 'notify_only', label: 'Notify only' },
  { value: 'allow_overage', label: 'Allow overage' },
  { value: 'block_at_limit', label: 'Block at limit' },
];

// ---- Sub-components --------------------------------------------------------

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 border-b pb-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {children}
      </h3>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

// Per-product collapsible feature panel
function ProductFeaturePanel({
  product,
  features,
  featuresLoading,
  selectedFeatureIds,
  onToggleFeature,
}: {
  product: Product;
  features: Feature[];
  featuresLoading: boolean;
  selectedFeatureIds: string[];
  onToggleFeature: (featureId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const productFeatures = features.filter(
    (f) => f.productId === product.numericId.toString(),
  );

  if (productFeatures.length === 0 && !featuresLoading) return null;

  return (
    <div className="rounded-md border">
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium hover:bg-muted/50"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{product.name} features</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {selectedFeatureIds.filter((id) =>
            productFeatures.some((f) => f.id === id),
          ).length}/{productFeatures.length} selected
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </button>
      {open && (
        <div className="border-t p-2">
          {featuresLoading ? (
            <p className="py-2 text-center text-xs text-muted-foreground">Loading features…</p>
          ) : productFeatures.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">No features defined for this product.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {productFeatures.map((feature) => (
                <label
                  key={feature.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition-colors hover:bg-muted/50"
                >
                  <input
                    type="checkbox"
                    checked={selectedFeatureIds.includes(feature.id)}
                    onChange={() => onToggleFeature(feature.id)}
                    className="h-3.5 w-3.5 shrink-0 accent-primary"
                  />
                  <span className="text-xs font-medium leading-snug">{feature.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---- Component -------------------------------------------------------------

export function CreateEditPlanDialog({ open, onClose, mode, pkg, products }: Props) {
  const dispatch = useAppDispatch();
  const [createPackage, createState] = useCreatePackageMutation();
  const [updatePackage, updateState] = useUpdatePackageMutation();
  const isSubmitting = createState.isLoading || updateState.isLoading;

  function defaultValues(): FormValues {
    if (mode === 'edit' && pkg) {
      const hasMonthly = pkg.monthlyPrice > 0;
      const hasAnnual = pkg.annualPrice !== null && pkg.annualPrice > 0;
      const billingCycle: FormValues['billingCycle'] =
        hasMonthly && hasAnnual ? 'BOTH' : hasMonthly ? 'MONTHLY' : 'ANNUAL';

      return {
        name: pkg.name,
        description: pkg.description ?? '',
        billingCycle,
        monthlyPrice: hasMonthly ? pkg.monthlyPrice : undefined,
        annualPrice: hasAnnual ? (pkg.annualPrice ?? undefined) : undefined,
        products: pkg.products.length > 0
          ? pkg.products.map((pp) => ({ productId: pp.productId, featureIds: pp.featureIds }))
          : [{ productId: '', featureIds: [] }],
        metricName: pkg.metricName ?? '',
        limitPerMonth: pkg.limitPerMonth ?? undefined,
        overagePolicy: pkg.overagePolicy ?? '',
        status: pkg.status === 'archived' ? 'ARCHIVED' : pkg.status === 'inactive' ? 'INACTIVE' : 'ACTIVE',
      };
    }
    return {
      name: '',
      description: '',
      billingCycle: 'MONTHLY',
      monthlyPrice: undefined,
      annualPrice: undefined,
      products: [{ productId: '', featureIds: [] }],
      metricName: '',
      limitPerMonth: undefined,
      overagePolicy: '',
      status: 'ACTIVE',
    };
  }

  const form = useForm<FormValues>({
    resolver: zodResolver(baseSchema),
    defaultValues: defaultValues(),
  });

  const { register, watch, setValue, formState: { errors }, reset, handleSubmit } = form;

  useEffect(() => {
    if (open) reset(defaultValues());
  }, [open, mode, pkg?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Feature fetching ------------------------------------------------------

  const productRows = watch('products');
  const selectedProductIds = productRows.map((r) => r.productId).filter(Boolean);

  const featureNumericIds = useMemo(
    () =>
      selectedProductIds
        .map((uuid) => products.find((p) => p.backendId === uuid)?.numericId ?? 0)
        .filter((n) => n > 0),
    [selectedProductIds, products],
  );

  const featuresQ = useGetFeaturesForProductsQuery(featureNumericIds, {
    skip: !open || featureNumericIds.length === 0,
  });
  const allFeatures = featuresQ.data ?? [];

  // ---- Product row helpers ---------------------------------------------------

  function addProductRow() {
    setValue('products', [...productRows, { productId: '', featureIds: [] }]);
  }

  function removeProductRow(idx: number) {
    setValue(
      'products',
      productRows.filter((_, i) => i !== idx),
      { shouldValidate: true },
    );
  }

  function setProductId(idx: number, newProductId: string) {
    const next = productRows.map((r, i) =>
      i === idx ? { productId: newProductId, featureIds: [] } : r,
    );
    setValue('products', next, { shouldValidate: true });
  }

  function toggleFeature(idx: number, featureId: string) {
    const row = productRows[idx];
    const next = row.featureIds.includes(featureId)
      ? row.featureIds.filter((id) => id !== featureId)
      : [...row.featureIds, featureId];
    const updated = productRows.map((r, i) =>
      i === idx ? { ...r, featureIds: next } : r,
    );
    setValue('products', updated);
  }

  // ---- Submit ----------------------------------------------------------------

  const onSubmit = handleSubmit(async (values) => {
    const productPayload = values.products
      .filter((r) => r.productId)
      .map((r) => ({ productId: r.productId, featureIds: r.featureIds }));

    try {
      if (mode === 'create') {
        await createPackage({
          name: values.name,
          products: productPayload,
          billingCycle: values.billingCycle,
          ...(values.monthlyPrice !== undefined && { monthlyPrice: values.monthlyPrice }),
          ...(values.annualPrice !== undefined && { annualPrice: values.annualPrice }),
          ...(values.description ? { description: values.description } : {}),
          ...(values.metricName ? { metricName: values.metricName } : {}),
          ...(values.limitPerMonth !== undefined ? { limitPerMonth: values.limitPerMonth } : {}),
          ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
          status: values.status as 'ACTIVE' | 'INACTIVE',
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: 'Package created successfully.' }));
      } else if (pkg) {
        await updatePackage({
          id: pkg.id,
          name: values.name,
          products: productPayload,
          ...(values.description !== undefined ? { description: values.description } : {}),
          ...(values.monthlyPrice !== undefined ? { monthlyPrice: values.monthlyPrice } : {}),
          ...(values.annualPrice !== undefined ? { annualPrice: values.annualPrice } : {}),
          ...(values.metricName ? { metricName: values.metricName } : {}),
          ...(values.limitPerMonth !== undefined ? { limitPerMonth: values.limitPerMonth } : {}),
          ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
          status: values.status,
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: 'Package updated successfully.' }));
      }
      onClose();
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      const message = (err as { data?: { message?: string } })?.data?.message;
      if (status === 404) {
        dispatch(toastPushed({ variant: 'destructive', message: 'Package not found. It may have been deleted.' }));
        onClose();
      } else if (status === 409) {
        dispatch(toastPushed({ variant: 'destructive', message: message ?? 'Conflict — cannot save package.' }));
      } else {
        dispatch(toastPushed({
          variant: 'destructive',
          message: `Failed to ${mode === 'create' ? 'create' : 'update'} package. Please try again.`,
        }));
      }
    }
  });

  // ---- Render ----------------------------------------------------------------

  const billingCycle = watch('billingCycle');
  const alreadySelectedProductIds = productRows.map((r) => r.productId).filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex h-[90vh] flex-col overflow-hidden sm:max-w-[720px]">
        <DialogHeader className="shrink-0">
          <DialogTitle>
            {mode === 'create' ? 'Create Package' : 'Edit Package'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-2 pr-4">

            {/* ---- Package Details ---------------------------------------- */}
            <section>
              <SectionHeading>Package Details</SectionHeading>
              <div className="space-y-3">
                <Field label="Name" htmlFor="pkg-name" required error={errors.name?.message}>
                  <Input id="pkg-name" placeholder="e.g. AI Starter Bundle" {...register('name')} />
                </Field>
                <Field label="Description" htmlFor="pkg-desc">
                  <Textarea
                    id="pkg-desc"
                    placeholder="Brief description of this package"
                    rows={2}
                    {...register('description')}
                  />
                </Field>
              </div>
            </section>

            {/* ---- Products + Features ------------------------------------ */}
            <section>
              <SectionHeading>Products &amp; Features</SectionHeading>
              {(errors.products as { message?: string })?.message && (
                <p className="mb-2 text-xs text-destructive">
                  {(errors.products as { message?: string }).message}
                </p>
              )}
              <div className="space-y-4">
                {productRows.map((row, idx) => {
                  const rowProduct = products.find((p) => p.backendId === row.productId);
                  const rowError = (errors.products as { [k: number]: { productId?: { message?: string } } })?.[idx]?.productId?.message;
                  const availableProducts = products.filter(
                    (p) => !alreadySelectedProductIds.includes(p.backendId) || p.backendId === row.productId,
                  );

                  return (
                    <div key={idx} className="rounded-lg border p-3 space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <Select
                            value={row.productId}
                            onValueChange={(v) => setProductId(idx, v)}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select a product…" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableProducts.map((p) => (
                                <SelectItem key={p.backendId} value={p.backendId}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {rowError && <p className="mt-1 text-xs text-destructive">{rowError}</p>}
                        </div>
                        {productRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => removeProductRow(idx)}
                          >
                            <X className="h-4 w-4" />
                            <span className="sr-only">Remove product</span>
                          </Button>
                        )}
                      </div>

                      {rowProduct && (
                        <ProductFeaturePanel
                          product={rowProduct}
                          features={allFeatures}
                          featuresLoading={featuresQ.isLoading}
                          selectedFeatureIds={row.featureIds}
                          onToggleFeature={(featureId) => toggleFeature(idx, featureId)}
                        />
                      )}
                    </div>
                  );
                })}

                {alreadySelectedProductIds.length < products.length && (() => {
                  const allRowsHaveFeature = productRows.every(
                    (r) => r.productId && r.featureIds.length > 0,
                  );
                  return (
                    <TooltipProvider delayDuration={300}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="w-full">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="w-full"
                              onClick={addProductRow}
                              disabled={!allRowsHaveFeature}
                            >
                              <Plus className="mr-1.5 h-3.5 w-3.5" />
                              Add product
                            </Button>
                          </span>
                        </TooltipTrigger>
                        {!allRowsHaveFeature && (
                          <TooltipContent>
                            Select at least one feature for each product before adding another
                          </TooltipContent>
                        )}
                      </Tooltip>
                    </TooltipProvider>
                  );
                })()}
              </div>
            </section>

            {/* ---- Pricing ------------------------------------------------ */}
            <section>
              <SectionHeading>Pricing</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Billing Cycle" required>
                  <Select
                    value={billingCycle}
                    onValueChange={(v) =>
                      setValue('billingCycle', v as FormValues['billingCycle'], { shouldValidate: true })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MONTHLY">Monthly only</SelectItem>
                      <SelectItem value="ANNUAL">Annual only</SelectItem>
                      <SelectItem value="BOTH">Both</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Currency">
                  <Input value="USD — US Dollar" readOnly className="bg-muted text-muted-foreground" />
                </Field>
              </div>
              <div className={`mt-3 grid gap-4 ${billingCycle === 'BOTH' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {(billingCycle === 'MONTHLY' || billingCycle === 'BOTH') && (
                  <Field
                    label="Monthly Price (USD)"
                    htmlFor="pkg-mprice"
                    required
                    error={errors.monthlyPrice?.message}
                  >
                    <Input
                      id="pkg-mprice"
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="e.g. 2400"
                      {...register('monthlyPrice')}
                    />
                  </Field>
                )}
                {(billingCycle === 'ANNUAL' || billingCycle === 'BOTH') && (
                  <Field
                    label="Annual Price (USD)"
                    htmlFor="pkg-aprice"
                    required
                    error={errors.annualPrice?.message}
                  >
                    <Input
                      id="pkg-aprice"
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="e.g. 24480"
                      {...register('annualPrice')}
                    />
                  </Field>
                )}
              </div>
            </section>

            {/* ---- Usage Limits (collapsible) ----------------------------- */}
            <UsageLimitsSection
              register={register}
              watch={watch}
              setValue={setValue}
              errors={errors}
            />

            {/* ---- Status ------------------------------------------------- */}
            <section>
              <SectionHeading>Status</SectionHeading>
              <Select
                value={watch('status')}
                onValueChange={(v) => setValue('status', v as FormValues['status'], { shouldValidate: true })}
              >
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                  {mode === 'edit' && <SelectItem value="ARCHIVED">Archived</SelectItem>}
                </SelectContent>
              </Select>
            </section>
          </div>

          <DialogFooter className="shrink-0 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save Package'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Collapsible usage limits section kept separate to avoid re-renders on collapse toggle
function UsageLimitsSection({
  register,
  watch,
  setValue,
  errors,
}: {
  register: ReturnType<typeof useForm<FormValues>>['register'];
  watch: ReturnType<typeof useForm<FormValues>>['watch'];
  setValue: ReturnType<typeof useForm<FormValues>>['setValue'];
  errors: ReturnType<typeof useForm<FormValues>>['formState']['errors'];
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section>
      <button
        type="button"
        className="flex w-full items-center justify-between border-b pb-2 text-left"
        onClick={() => setExpanded((e) => !e)}
      >
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Usage Limits <span className="ml-1 text-[10px] normal-case font-normal">(optional)</span>
        </h3>
        {expanded
          ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pkg-metric">Metric Name</Label>
              <Input id="pkg-metric" placeholder="e.g. ai_credits" {...register('metricName')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pkg-limit">Limit per Month</Label>
              <Input id="pkg-limit" type="number" min={0} placeholder="e.g. 2000" {...register('limitPerMonth')} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Overage Policy</Label>
            <Select
              value={watch('overagePolicy') ?? ''}
              onValueChange={(v) => setValue('overagePolicy', v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select policy" />
              </SelectTrigger>
              <SelectContent>
                {OVERAGE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </section>
  );
}
