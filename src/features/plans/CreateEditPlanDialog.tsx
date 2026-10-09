import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { FieldErrors } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/ui/badge';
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
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useGetPackageCategoriesDropdownQuery } from '@/features/packageCategories/api';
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

// Surfaces a `products` validation error regardless of whether RHF/zod
// attached it at the array level (e.g. "At least one product is required")
// or nested on one item (e.g. a row with a blank productId) — a nested-only
// error previously had no visible message anywhere in the dialog, so a
// broken row silently blocked submit with no feedback at all.
function productsErrorMessage(errors: FieldErrors<FormValues>): string | undefined {
  const productsError = errors.products;
  if (!productsError) return undefined;
  if ('message' in productsError && typeof productsError.message === 'string') {
    return productsError.message;
  }
  for (const item of Object.values(productsError)) {
    for (const fieldError of Object.values(item ?? {})) {
      const message = (fieldError as { message?: string } | undefined)?.message;
      if (message) return message;
    }
  }
  return undefined;
}

// Sentinel for the Main Product <Select>'s "— None —" option — Radix Select
// reserves the empty string to mean "nothing selected" (shows the
// placeholder), so a real, non-empty value is needed for an explicit
// "clear the Main Product" choice.
const NONE_PRODUCT = '__none__';

// Same reasoning as NONE_PRODUCT, for the Package Category <Select>'s
// "— None —" option.
const NONE_CATEGORY = '__none_category__';

// ---- Schemas ---------------------------------------------------------------

const productRowSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  featureIds: z.array(z.string()),
  // True = this package's Main Product, false = an Add-on. At most one row
  // may be true — enforced in the UI (toggling one clears the rest) and
  // backstopped server-side (Package Composition Rules).
  isRequired: z.boolean(),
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
  packageCategoryId: z.number().optional(),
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

// Resolves a selected-product row to its Product record, labels it Main/Add-on,
// and renders its ProductFeaturePanel — used directly under both the Main
// Product picker and the Add-on Products picker, so each picker's own
// feature panel(s) sit right beneath it rather than in one combined list.
function ProductFeatureBlock({
  row,
  products,
  allFeatures,
  featuresLoading,
  onToggleFeature,
}: {
  row: { productId: string; featureIds: string[]; isRequired: boolean };
  products: Product[];
  allFeatures: Feature[];
  featuresLoading: boolean;
  onToggleFeature: (productId: string, featureId: string) => void;
}) {
  const rowProduct = products.find((p) => p.backendId === row.productId);
  if (!rowProduct) return null;

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{rowProduct.name}</span>
        <Badge variant={row.isRequired ? 'info' : 'secondary'}>
          {row.isRequired ? 'Main' : 'Add-on'}
        </Badge>
      </div>
      <ProductFeaturePanel
        product={rowProduct}
        features={allFeatures}
        featuresLoading={featuresLoading}
        selectedFeatureIds={row.featureIds}
        onToggleFeature={(featureId) => onToggleFeature(row.productId, featureId)}
      />
    </div>
  );
}

// ---- Component -------------------------------------------------------------

export function CreateEditPlanDialog({ open, onClose, mode, pkg, products }: Props) {
  const dispatch = useAppDispatch();
  const [createPackage, createState] = useCreatePackageMutation();
  const [updatePackage, updateState] = useUpdatePackageMutation();
  const isSubmitting = createState.isLoading || updateState.isLoading;
  const packageCategoriesQ = useGetPackageCategoriesDropdownQuery(undefined, { skip: !open });
  const packageCategories = packageCategoriesQ.data ?? [];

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
        packageCategoryId: pkg.packageCategoryId ?? undefined,
        products: pkg.products.map((pp) => ({
          productId: pp.productId,
          featureIds: pp.featureIds,
          isRequired: pp.isRequired,
        })),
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
      packageCategoryId: undefined,
      products: [],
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

  const {
    register,
    watch,
    setValue,
    clearErrors,
    formState: { errors },
    reset,
    handleSubmit,
  } = form;

  useEffect(() => {
    if (open) reset(defaultValues());
  }, [open, mode, pkg?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Belt-and-suspenders: chargeCycle must always be 'WEEKLY' or 'MONTHLY'
  // (the enum baseSchema validates against). Two failure modes guarded here:
  // (1) the value itself somehow isn't one of the two — force it back;
  // (2) the value IS already valid but a stale error from an earlier
  // validation pass is still sitting in formState (observed live: display
  // correctly showed "Monthly" while the old "received ''" message stayed
  // stuck underneath, from a setValue({shouldValidate:true}) fired on the
  // `products` field elsewhere racing an in-flight reset()) — clear it
  // explicitly rather than relying on the next full-schema validation to
  // happen to overwrite it.
  const chargeCycleValue = watch('chargeCycle');
  useEffect(() => {
    if (!open) return;
    const isValid = chargeCycleValue === 'WEEKLY' || chargeCycleValue === 'MONTHLY';
    if (!isValid) {
      setValue('chargeCycle', 'MONTHLY', { shouldValidate: true });
    } else if (errors.chargeCycle) {
      clearErrors('chargeCycle');
    }
  }, [open, chargeCycleValue, errors.chargeCycle]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ---- Product selection helpers ----------------------------------------------
  // `products` stores one row per selected product ({ productId, featureIds,
  // isRequired }) regardless of how it's picked — the Main Product <Select>
  // (0 or 1, isRequired: true) and the Add-on Products <MultiSelect> (0..many,
  // isRequired: false) are just two different UI surfaces writing into the
  // same underlying array, keeping it a direct match for the submit payload
  // and for Package Composition Rules (at most one isRequired: true row).

  const mainProductId = productRows.find((r) => r.isRequired)?.productId ?? '';
  const addonProductIds = productRows.filter((r) => !r.isRequired).map((r) => r.productId);

  function setMainProduct(newProductId: string) {
    // `.filter((r) => r.productId)` guards against a stray blank-productId
    // row (e.g. a leftover placeholder) ever reaching the submit payload —
    // one previously slipped through here silently and blocked submit with
    // an unshown "Select a product" error nested at products[n].productId.
    const addons = productRows.filter((r) => !r.isRequired && r.productId);
    const next =
      newProductId && newProductId !== NONE_PRODUCT
        ? [{ productId: newProductId, featureIds: [], isRequired: true }, ...addons]
        : addons;
    setValue('products', next, { shouldValidate: true });
  }

  function setAddonProducts(nextIds: string[]) {
    const main = productRows.filter((r) => r.isRequired && r.productId);
    const existingByProductId = new Map(productRows.map((r) => [r.productId, r]));
    const addons = nextIds
      .filter(Boolean)
      .map((id) => existingByProductId.get(id) ?? { productId: id, featureIds: [], isRequired: false });
    setValue('products', [...main, ...addons], { shouldValidate: true });
  }

  function toggleFeature(productId: string, featureId: string) {
    const next = productRows.map((r) =>
      r.productId === productId
        ? {
            ...r,
            featureIds: r.featureIds.includes(featureId)
              ? r.featureIds.filter((id) => id !== featureId)
              : [...r.featureIds, featureId],
          }
        : r,
    );
    setValue('products', next);
  }

  // ---- Submit ----------------------------------------------------------------

  const onSubmit = handleSubmit(async (values) => {
    const productPayload = values.products
      .filter((r) => r.productId)
      .map((r) => ({ productId: r.productId, featureIds: r.featureIds, isRequired: r.isRequired }));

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
          ...(values.packageCategoryId !== undefined
            ? { packageCategoryId: values.packageCategoryId }
            : {}),
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: 'Package created successfully.' }));
      } else if (pkg) {
        // Distinguish "untouched" (omit — no-op) from "explicitly cleared
        // back to None" (send null) — both collapse to
        // values.packageCategoryId === undefined, so the difference is
        // whether the package had a category before this edit.
        const packageCategoryIdForUpdate =
          values.packageCategoryId !== undefined
            ? values.packageCategoryId
            : pkg.packageCategoryId != null
              ? null
              : undefined;

        await updatePackage({
          id: pkg.id,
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
          ...(packageCategoryIdForUpdate !== undefined
            ? { packageCategoryId: packageCategoryIdForUpdate }
            : {}),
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
  const packageCategoryId = watch('packageCategoryId');
  const hasWeekly  = paymentPlan.includes('WEEKLY');
  const hasMonthly = paymentPlan.includes('MONTHLY');
  const hasYearly  = paymentPlan.includes('YEARLY');
  const priceCount = [hasWeekly, hasMonthly, hasYearly].filter(Boolean).length;
  const priceGridCls = priceCount === 3 ? 'grid-cols-3' : priceCount === 2 ? 'grid-cols-2' : 'grid-cols-1';

  // Each picker only lists products of its own ancile_product_category:
  // Main Product <- MAIN, Add-on Products <- ADD_ON. A product already
  // picked as the Main Product can't also be an Add-on, and vice versa —
  // Package Composition Rules. The `|| already selected` clause keeps an
  // existing package's product visible in its picker even if that
  // product's category changed after the package was created, so editing
  // never silently drops it from the list.
  const mainProductOptions = products.filter(
    (p) =>
      (p.productCategoryCode === 'MAIN' || p.backendId === mainProductId) &&
      !addonProductIds.includes(p.backendId),
  );
  const addonOptions = products
    .filter(
      (p) =>
        (p.productCategoryCode === 'ADD_ON' || addonProductIds.includes(p.backendId)) &&
        p.backendId !== mainProductId,
    )
    .map((p) => ({ id: p.backendId, label: p.name }));

  // Split so each picker's own feature panel(s) render directly beneath it,
  // instead of one combined list below both pickers.
  const mainProductRow = productRows.find((r) => r.isRequired);
  const addonRows = productRows.filter((r) => !r.isRequired);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex h-[90vh] flex-col overflow-hidden sm:max-w-[840px]">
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
                <Field
                  label="Name"
                  htmlFor="pkg-name"
                  required={mode === 'create'}
                  error={errors.name?.message}
                >
                  <Input
                    id="pkg-name"
                    placeholder="e.g. AI Starter Bundle"
                    disabled={mode === 'edit'}
                    className={mode === 'edit' ? 'bg-muted text-muted-foreground' : undefined}
                    {...register('name')}
                  />
                  {mode === 'edit' && (
                    <p className="text-xs text-muted-foreground">
                      Package name cannot be changed after creation.
                    </p>
                  )}
                </Field>
                <Field label="Description" htmlFor="pkg-desc">
                  <Textarea
                    id="pkg-desc"
                    placeholder="Brief description of this package"
                    rows={2}
                    {...register('description')}
                  />
                </Field>
                <Field label="Package Category" htmlFor="pkg-category">
                  <Select
                    value={packageCategoryId != null ? String(packageCategoryId) : NONE_CATEGORY}
                    onValueChange={(v) =>
                      setValue('packageCategoryId', v === NONE_CATEGORY ? undefined : Number(v), {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="pkg-category">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_CATEGORY}>— None —</SelectItem>
                      {packageCategories.map((c) => (
                        <SelectItem key={c.id} value={String(c.packageCategoryId)}>
                          {c.name}
                          {!c.isPrimary && ' (Add-on)'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </section>

            {/* ---- Products + Features ------------------------------------ */}
            <section>
              <SectionHeading>Products &amp; Features</SectionHeading>
              {productsErrorMessage(errors) && (
                <p className="mb-2 text-xs text-destructive">{productsErrorMessage(errors)}</p>
              )}
              <div className="space-y-4">
                <Field label="Main Product" htmlFor="pkg-main-product">
                  <Select
                    value={mainProductId || NONE_PRODUCT}
                    onValueChange={setMainProduct}
                  >
                    <SelectTrigger id="pkg-main-product">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_PRODUCT}>— None —</SelectItem>
                      {mainProductOptions.map((p) => (
                        <SelectItem key={p.backendId} value={p.backendId}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Optional. A package may have at most one Main Product.
                  </p>
                </Field>

                {/* Main Product's own feature panel sits directly under its
                    picker — not mixed in with the Add-on section below. */}
                {mainProductRow && (
                  <ProductFeatureBlock
                    row={mainProductRow}
                    products={products}
                    allFeatures={allFeatures}
                    featuresLoading={featuresQ.isLoading}
                    onToggleFeature={toggleFeature}
                  />
                )}

                <Field label="Add-on Products">
                  <MultiSelect
                    options={addonOptions}
                    selected={addonProductIds}
                    onChange={setAddonProducts}
                    placeholder="Select add-on products…"
                  />
                </Field>

                {/* Each Add-on's own feature panel sits directly under the
                    Add-on Products picker, in selection order. */}
                {addonRows.map((row) => (
                  <ProductFeatureBlock
                    key={row.productId}
                    row={row}
                    products={products}
                    allFeatures={allFeatures}
                    featuresLoading={featuresQ.isLoading}
                    onToggleFeature={toggleFeature}
                  />
                ))}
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
              {mode === 'edit' && pkg && (pkg.stripeProductId || pkg.pricing.some((p) => p.stripePriceId)) && (
                <div className="mt-3 space-y-1.5 rounded-md border bg-muted/40 px-3 py-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Synced to Stripe
                  </p>
                  {pkg.stripeProductId && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <Badge variant="secondary">Product</Badge>
                      <span className="font-mono text-muted-foreground">{pkg.stripeProductId}</span>
                    </div>
                  )}
                  {pkg.pricing.map((p) => (
                    <div key={p.priceType} className="flex flex-wrap items-center gap-1.5 text-xs">
                      <Badge variant="secondary">{p.priceType}</Badge>
                      {p.stripePriceId && (
                        <>
                          <span className="text-muted-foreground">ACH:</span>
                          <span className="font-mono text-muted-foreground">{p.stripePriceId}</span>
                        </>
                      )}
                      {p.stripeCardPriceId && (
                        <>
                          <span className="text-muted-foreground">Card (+3%):</span>
                          <span className="font-mono text-muted-foreground">{p.stripeCardPriceId}</span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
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
