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
import type { PricingEntry } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Feature, Package, Product } from '@/types/domain';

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

const PAYMENT_PLAN_OPTIONS = [
  { value: 'WEEKLY',                label: 'Weekly only' },
  { value: 'MONTHLY',               label: 'Monthly only' },
  { value: 'YEARLY',                label: 'Yearly only' },
  { value: 'WEEKLY_MONTHLY',        label: 'Weekly or Monthly' },
  { value: 'MONTHLY_YEARLY',        label: 'Monthly or Yearly' },
  { value: 'WEEKLY_MONTHLY_YEARLY', label: 'Weekly, Monthly or Yearly' },
] as const;

type PaymentPlan = (typeof PAYMENT_PLAN_OPTIONS)[number]['value'];

const baseSchema = z.object({
  name: z.string().min(2, 'Package name must be at least 2 characters'),
  description: z.string().optional(),
  paymentPlan:  z.enum(['WEEKLY', 'MONTHLY', 'YEARLY', 'WEEKLY_MONTHLY', 'MONTHLY_YEARLY', 'WEEKLY_MONTHLY_YEARLY']),
  chargeCycle:  z.enum(['WEEKLY', 'MONTHLY']),
  weeklyPrice:  optionalNum,
  monthlyPrice: optionalNum,
  yearlyPrice:  optionalNum,
  setupFee: optionalNum,
  products: z.array(productRowSchema).min(1, 'At least one product is required'),
  metricName: z.string().optional(),
  limitRange: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
  limitMin: optionalNum,
  limitMax: optionalNum,
  overagePolicy: z.string().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
}).superRefine((d, ctx) => {
  if (d.paymentPlan.includes('WEEKLY') && d.weeklyPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['weeklyPrice'], message: 'Weekly price is required' });
  }
  if (d.paymentPlan.includes('MONTHLY') && d.monthlyPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['monthlyPrice'], message: 'Monthly price is required' });
  }
  if (d.paymentPlan.includes('YEARLY') && d.yearlyPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['yearlyPrice'], message: 'Yearly price is required' });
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
      const weeklyEntry  = pkg.pricing.find((p) => p.priceType === 'WEEKLY');
      const monthlyEntry = pkg.pricing.find((p) => p.priceType === 'MONTHLY');
      const yearlyEntry  = pkg.pricing.find((p) => p.priceType === 'YEARLY');
      const hw = !!weeklyEntry, hm = !!monthlyEntry, hy = !!yearlyEntry;
      const paymentPlan: PaymentPlan =
        hw && hm && hy ? 'WEEKLY_MONTHLY_YEARLY' :
        hm && hy       ? 'MONTHLY_YEARLY' :
        hw && hm       ? 'WEEKLY_MONTHLY' :
        hw             ? 'WEEKLY' :
        hy             ? 'YEARLY' : 'MONTHLY';
      return {
        name: pkg.name,
        description: pkg.description ?? '',
        paymentPlan,
        chargeCycle: hw ? 'WEEKLY' : 'MONTHLY',
        weeklyPrice:  weeklyEntry?.priceValue,
        monthlyPrice: monthlyEntry?.priceValue,
        yearlyPrice:  yearlyEntry?.priceValue,
        setupFee: pkg.setupFee ?? undefined,
        products: pkg.products.length > 0
          ? pkg.products.map((pp) => ({ productId: pp.productId, featureIds: pp.featureIds }))
          : [{ productId: '', featureIds: [] }],
        metricName: pkg.metricName ?? '',
        limitRange: (pkg.limitRange?.toUpperCase() as FormValues['limitRange']) ?? undefined,
        limitMin: pkg.limitMin ?? undefined,
        limitMax: pkg.limitMax ?? undefined,
        overagePolicy: pkg.overagePolicy ?? '',
        status: pkg.status === 'archived' ? 'ARCHIVED' : pkg.status === 'inactive' ? 'INACTIVE' : 'ACTIVE',
      };
    }
    return {
      name: '',
      description: '',
      paymentPlan:  'MONTHLY',
      chargeCycle:  'MONTHLY',
      weeklyPrice:  undefined,
      monthlyPrice: undefined,
      yearlyPrice:  undefined,
      setupFee: undefined,
      products: [{ productId: '', featureIds: [] }],
      metricName: '',
      limitRange: undefined,
      limitMin: undefined,
      limitMax: undefined,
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

    const pricing: PricingEntry[] = [
      ...(values.paymentPlan.includes('WEEKLY')  && values.weeklyPrice  !== undefined ? [{ priceType: 'WEEKLY'  as const, priceValue: values.weeklyPrice  }] : []),
      ...(values.paymentPlan.includes('MONTHLY') && values.monthlyPrice !== undefined ? [{ priceType: 'MONTHLY' as const, priceValue: values.monthlyPrice }] : []),
      ...(values.paymentPlan.includes('YEARLY')  && values.yearlyPrice  !== undefined ? [{ priceType: 'YEARLY'  as const, priceValue: values.yearlyPrice  }] : []),
    ];

    try {
      if (mode === 'create') {
        await createPackage({
          name: values.name,
          products: productPayload,
          pricing,
          chargeCycle: values.chargeCycle,
          ...(values.description ? { description: values.description } : {}),
          ...(values.metricName ? { metricName: values.metricName } : {}),
          ...(values.limitRange !== undefined ? { limitRange: values.limitRange } : {}),
          ...(values.limitMin !== undefined ? { limitMin: values.limitMin } : {}),
          ...(values.limitMax !== undefined ? { limitMax: values.limitMax } : {}),
          ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
          status: values.status as 'ACTIVE' | 'INACTIVE',
          ...(values.setupFee !== undefined ? { setupFee: values.setupFee } : {}),
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: 'Package created successfully.' }));
      } else if (pkg) {
        await updatePackage({
          id: pkg.id,
          name: values.name,
          products: productPayload,
          pricing,
          chargeCycle: values.chargeCycle,
          ...(values.description !== undefined ? { description: values.description } : {}),
          ...(values.metricName ? { metricName: values.metricName } : {}),
          ...(values.limitRange !== undefined ? { limitRange: values.limitRange } : {}),
          ...(values.limitMin !== undefined ? { limitMin: values.limitMin } : {}),
          ...(values.limitMax !== undefined ? { limitMax: values.limitMax } : {}),
          ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
          status: values.status,
          ...(values.setupFee !== undefined ? { setupFee: values.setupFee } : {}),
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

  const paymentPlan = watch('paymentPlan');
  const chargeCycle = watch('chargeCycle');
  const hasWeekly  = paymentPlan.includes('WEEKLY');
  const hasMonthly = paymentPlan.includes('MONTHLY');
  const hasYearly  = paymentPlan.includes('YEARLY');
  const priceCount = [hasWeekly, hasMonthly, hasYearly].filter(Boolean).length;
  const priceGridCls = priceCount === 3 ? 'grid-cols-3' : priceCount === 2 ? 'grid-cols-2' : 'grid-cols-1';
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
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto py-2 pl-1 pr-4">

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
              <div className="grid grid-cols-3 gap-4">
                <Field label="Payment Plan" required error={errors.paymentPlan?.message}>
                  <Select
                    value={paymentPlan}
                    onValueChange={(v) => {
                      const newPlan = v as PaymentPlan;
                      setValue('paymentPlan', newPlan, { shouldValidate: true });
                      if (newPlan === 'WEEKLY') {
                        setValue('chargeCycle', 'WEEKLY', { shouldValidate: true });
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_PLAN_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Charge Cycle" required error={errors.chargeCycle?.message}>
                  <Select
                    value={chargeCycle}
                    onValueChange={(v) =>
                      setValue('chargeCycle', v as FormValues['chargeCycle'], { shouldValidate: true })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="WEEKLY">Weekly</SelectItem>
                      {paymentPlan !== 'WEEKLY' && <SelectItem value="MONTHLY">Monthly</SelectItem>}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Currency">
                  <Input value="USD — US Dollar" readOnly className="bg-muted text-muted-foreground" />
                </Field>
              </div>
              <div className={`mt-3 grid gap-4 ${priceGridCls}`}>
                {hasWeekly && (
                  <Field label="Weekly Price (USD)" htmlFor="pkg-wprice" required error={errors.weeklyPrice?.message}>
                    <Input id="pkg-wprice" type="number" min={0} step={0.01} placeholder="e.g. 600" {...register('weeklyPrice')} />
                  </Field>
                )}
                {hasMonthly && (
                  <Field label="Monthly Price (USD)" htmlFor="pkg-mprice" required error={errors.monthlyPrice?.message}>
                    <Input id="pkg-mprice" type="number" min={0} step={0.01} placeholder="e.g. 2400" {...register('monthlyPrice')} />
                  </Field>
                )}
                {hasYearly && (
                  <Field label="Yearly Price (USD)" htmlFor="pkg-aprice" required error={errors.yearlyPrice?.message}>
                    <Input id="pkg-aprice" type="number" min={0} step={0.01} placeholder="e.g. 24480" {...register('yearlyPrice')} />
                  </Field>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-4">
                <Field
                  label="Setup Fee (USD, optional)"
                  htmlFor="pkg-setup-fee"
                  error={errors.setupFee?.message}
                >
                  <Input
                    id="pkg-setup-fee"
                    type="number"
                    min={0}
                    step={0.01}
                    placeholder="e.g. 500"
                    {...register('setupFee')}
                  />
                </Field>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Charged once alongside the recurring price on a client&apos;s first billing cycle
                only — never repeated on renewal. Leave blank for no fee.
              </p>
            </section>

            {/* ---- Usage Limits (collapsible) ----------------------------- */}
            <UsageLimitsSection
              register={register}
              watch={watch}
              setValue={setValue}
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
}: {
  register: ReturnType<typeof useForm<FormValues>>['register'];
  watch: ReturnType<typeof useForm<FormValues>>['watch'];
  setValue: ReturnType<typeof useForm<FormValues>>['setValue'];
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
              <Label>Target Range</Label>
              <Select
                value={watch('limitRange') ?? ''}
                onValueChange={(v) => setValue('limitRange', v as FormValues['limitRange'])}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select period" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="WEEKLY">Weekly</SelectItem>
                  <SelectItem value="MONTHLY">Monthly</SelectItem>
                  <SelectItem value="YEARLY">Yearly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Target Value</Label>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pkg-limit-min" className="text-xs text-muted-foreground">Min</Label>
                  <Input id="pkg-limit-min" type="number" min={0} placeholder="e.g. 100" {...register('limitMin')} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pkg-limit-max" className="text-xs text-muted-foreground">Max</Label>
                  <Input id="pkg-limit-max" type="number" min={0} placeholder="e.g. 2000" {...register('limitMax')} />
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pkg-metric">Usage Metric</Label>
              <Input id="pkg-metric" placeholder="e.g. ai_credits" {...register('metricName')} />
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
        </div>
      )}
    </section>
  );
}
