import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  BACKEND_PRODUCT_IDS,
  useCreatePlanMutation,
  useGetFeaturesForProductsQuery,
  useUpdatePlanMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Plan, Product } from '@/types/domain';

// ---- Helpers ---------------------------------------------------------------

const optionalNum = z.preprocess(
  (v) => (v === '' || v === undefined || v === null ? undefined : Number(v)),
  z.number().min(0).optional(),
);

const requiredNum = z.preprocess(
  (v) => (v === '' || v === undefined || v === null ? undefined : Number(v)),
  z.number({ required_error: 'Price is required' }).min(0, 'Price must be 0 or more'),
);

// ---- Schemas ---------------------------------------------------------------

const createSchema = z
  .object({
    mode: z.literal('create'),
    name: z.string().min(2, 'Plan name must be at least 2 characters'),
    productFrontendIds: z
      .array(z.string().min(1, 'Select a product'))
      .min(1, 'At least one product is required'),
    description: z.string().optional(),
    monthlyPrice: optionalNum,
    annualPrice: optionalNum,
    billingCycle: z.enum(['monthly', 'annual', 'both']),
    metricName: z.string().optional(),
    limitPerMonth: optionalNum,
    overagePolicy: z.string().optional(),
    featureIds: z.array(z.string()).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']),
  })
  .superRefine((d, ctx) => {
    if ((d.billingCycle === 'monthly' || d.billingCycle === 'both') && d.monthlyPrice === undefined) {
      ctx.addIssue({ code: 'custom', path: ['monthlyPrice'], message: 'Monthly price is required' });
    }
    if ((d.billingCycle === 'annual' || d.billingCycle === 'both') && d.annualPrice === undefined) {
      ctx.addIssue({ code: 'custom', path: ['annualPrice'], message: 'Annual price is required' });
    }
  });

const editSchema = z.object({
  mode: z.literal('edit'),
  name: z.string().min(2, 'Plan name must be at least 2 characters'),
  description: z.string().optional(),
  price: requiredNum,
  metricName: z.string().optional(),
  limitPerMonth: optionalNum,
  overagePolicy: z.string().optional(),
  featureIds: z.array(z.string()).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
});

type CreateFormValues = z.infer<typeof createSchema>;
type EditFormValues = z.infer<typeof editSchema>;

// ---- Props -----------------------------------------------------------------

interface CreateMode {
  mode: 'create';
  plan?: undefined;
  products: Product[];
}

interface EditMode {
  mode: 'edit';
  plan: Plan;
  products: Product[];
}

type Props = (CreateMode | EditMode) & {
  open: boolean;
  onClose: () => void;
};

const OVERAGE_OPTIONS = [
  { value: 'notify_80_block_100', label: 'Notify at 80%, Block at 100%' },
  { value: 'notify_only', label: 'Notify only' },
  { value: 'allow_overage', label: 'Allow overage' },
  { value: 'block_at_limit', label: 'Block at limit' },
];

// ---- Sub-components --------------------------------------------------------

function IconTooltipButton({
  icon: Icon,
  tooltip,
  onClick,
}: {
  icon: React.ElementType;
  tooltip: string;
  onClick: () => void;
}) {
  return (
    <div className="group relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-9 w-9 shrink-0"
        onClick={onClick}
      >
        <Icon className="h-4 w-4" />
      </Button>
      <span className="pointer-events-none absolute bottom-full right-0 mb-1 whitespace-nowrap rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground opacity-0 transition-opacity z-50 group-hover:opacity-100">
        {tooltip}
      </span>
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 border-b pb-2">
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

// ---- Component -------------------------------------------------------------

export function CreateEditPlanDialog({ open, onClose, mode, plan, products }: Props) {
  const dispatch = useAppDispatch();
  const [createPlan, createState] = useCreatePlanMutation();
  const [updatePlan, updateState] = useUpdatePlanMutation();
  const isSubmitting = createState.isLoading || updateState.isLoading;

  // ---- Forms ----------------------------------------------------------------

  const createForm = useForm<CreateFormValues>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      mode: 'create',
      name: '',
      productFrontendIds: [''],
      description: '',
      monthlyPrice: undefined,
      annualPrice: undefined,
      billingCycle: 'monthly',
      metricName: '',
      limitPerMonth: undefined,
      overagePolicy: '',
      featureIds: [],
      status: 'ACTIVE',
    },
  });

  const editForm = useForm<EditFormValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      mode: 'edit',
      name: '',
      description: '',
      price: 0,
      metricName: '',
      limitPerMonth: undefined,
      overagePolicy: '',
      featureIds: [],
      status: 'ACTIVE',
    },
  });

  // ---- Feature query --------------------------------------------------------

  const selectedProductFrontendIds = createForm.watch('productFrontendIds') ?? [''];

  const featureNumericIds =
    mode === 'create'
      ? selectedProductFrontendIds
          .filter(Boolean)
          .map((id) => products.find((p) => p.id === id)?.numericId ?? 0)
          .filter((n) => n > 0)
      : (() => {
          const n =
            products.find((p) => p.id === plan?.productId || p.backendId === plan?.productId)
              ?.numericId ?? 0;
          return n ? [n] : [];
        })();

  const featuresQuery = useGetFeaturesForProductsQuery(featureNumericIds, {
    skip: !open || featureNumericIds.length === 0,
  });

  const features = featuresQuery.data ?? [];

  // ---- Reset on open --------------------------------------------------------

  useEffect(() => {
    if (!open) return;
    if (mode === 'create') {
      createForm.reset({
        mode: 'create',
        name: '',
        productFrontendIds: [''],
        description: '',
        monthlyPrice: undefined,
        annualPrice: undefined,
        billingCycle: 'monthly',
        metricName: '',
        limitPerMonth: undefined,
        overagePolicy: '',
        featureIds: [],
        status: 'ACTIVE',
      });
    } else if (plan) {
      editForm.reset({
        mode: 'edit',
        name: plan.name,
        description: plan.description ?? '',
        price: plan.price,
        metricName: plan.metricName ?? '',
        limitPerMonth: plan.limitPerMonth,
        overagePolicy: plan.overagePolicy ?? '',
        featureIds: plan.featureIds ?? [],
        status:
          plan.status === 'archived' ? 'ARCHIVED' : plan.status === 'inactive' ? 'INACTIVE' : 'ACTIVE',
      });
    }
  }, [open, mode, plan]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Handlers ------------------------------------------------------------

  const handleCreate = createForm.handleSubmit(async (values) => {
    const planTypesToCreate: Array<'MONTHLY' | 'ANNUAL'> =
      values.billingCycle === 'both'
        ? ['MONTHLY', 'ANNUAL']
        : values.billingCycle === 'annual'
          ? ['ANNUAL']
          : ['MONTHLY'];

    try {
      for (const productFrontendId of values.productFrontendIds) {
        const product = products.find((p) => p.id === productFrontendId);
        if (!product) continue;
        for (const planType of planTypesToCreate) {
          const price =
            planType === 'MONTHLY' ? (values.monthlyPrice ?? 0) : (values.annualPrice ?? 0);
          await createPlan({
            productBackendId: product.backendId,
            name: values.name,
            planType,
            price,
            ...(values.description ? { description: values.description } : {}),
            ...(values.metricName ? { metricName: values.metricName } : {}),
            ...(values.limitPerMonth !== undefined ? { limitPerMonth: values.limitPerMonth } : {}),
            ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
            featureIds: values.featureIds ?? [],
            status: values.status,
          }).unwrap();
        }
      }
      dispatch(toastPushed({ variant: 'success', message: 'Plan created successfully.' }));
      onClose();
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Failed to create plan. Please try again.' }));
    }
  });

  const handleEdit = editForm.handleSubmit(async (values) => {
    if (!plan) return;
    const productBackendId = BACKEND_PRODUCT_IDS[plan.productId] ?? plan.productId;
    try {
      await updatePlan({
        productBackendId,
        planId: plan.id,
        name: values.name,
        price: values.price,
        ...(values.description ? { description: values.description } : {}),
        ...(values.metricName ? { metricName: values.metricName } : {}),
        ...(values.limitPerMonth !== undefined ? { limitPerMonth: values.limitPerMonth } : {}),
        ...(values.overagePolicy ? { overagePolicy: values.overagePolicy } : {}),
        featureIds: values.featureIds ?? [],
        status: values.status,
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: 'Plan updated successfully.' }));
      onClose();
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Failed to update plan. Please try again.' }));
    }
  });

  // ---- Shared feature checkboxes -------------------------------------------

  function FeatureCheckboxes({
    value,
    onChange,
  }: {
    value: string[];
    onChange: (ids: string[]) => void;
  }) {
    if (featuresQuery.isLoading) {
      return <p className="text-xs text-muted-foreground">Loading features…</p>;
    }
    if (featureNumericIds.length === 0) {
      return (
        <p className="text-xs text-muted-foreground">Select a product to see available features.</p>
      );
    }
    if (features.length === 0) {
      return <p className="text-xs text-muted-foreground">No features defined for this product.</p>;
    }
    return (
      <div className="max-h-[180px] overflow-y-auto rounded-md border p-2">
        <div className="grid grid-cols-2 gap-1.5">
        {features.map((feature) => {
          const checked = value.includes(feature.id);
          return (
            <label
              key={feature.id}
              className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition-colors hover:bg-muted/50"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => {
                  onChange(
                    e.target.checked
                      ? [...value, feature.id]
                      : value.filter((id) => id !== feature.id),
                  );
                }}
                className="h-3.5 w-3.5 shrink-0 accent-primary"
              />
              <span className="text-xs font-medium leading-snug">{feature.name}</span>
            </label>
          );
        })}
        </div>
      </div>
    );
  }

  // ---- Product + inline features list (create mode only) -------------------

  function ProductSelectorList() {
    const ids = createForm.watch('productFrontendIds');
    const selectedFeatureIds = createForm.watch('featureIds') ?? [];
    const formErrors = createForm.formState.errors;
    const canAddMore = ids.length < products.length;

    // Group fetched features by numeric productId (stored as string in Feature.productId)
    const featuresByNumericId = new Map<string, typeof features>();
    for (const f of features) {
      const bucket = featuresByNumericId.get(f.productId) ?? [];
      featuresByNumericId.set(f.productId, [...bucket, f]);
    }

    function getProductFeatures(frontendId: string) {
      const product = products.find((p) => p.id === frontendId);
      if (!product) return [];
      return featuresByNumericId.get(product.numericId.toString()) ?? [];
    }

    function updateAt(idx: number, newId: string) {
      // Remove features that belonged to the old product selection
      const oldFeatures = getProductFeatures(ids[idx]);
      const oldIds = new Set(oldFeatures.map((f) => f.id));
      createForm.setValue('featureIds', selectedFeatureIds.filter((id) => !oldIds.has(id)));

      const next = [...ids];
      next[idx] = newId;
      createForm.setValue('productFrontendIds', next, { shouldValidate: true });
    }

    function addRow() {
      createForm.setValue('productFrontendIds', [...ids, ''], { shouldValidate: true });
    }

    function removeRow(idx: number) {
      const removedFeatures = getProductFeatures(ids[idx]);
      const removedIds = new Set(removedFeatures.map((f) => f.id));
      createForm.setValue('featureIds', selectedFeatureIds.filter((id) => !removedIds.has(id)));
      createForm.setValue(
        'productFrontendIds',
        ids.filter((_, i) => i !== idx),
        { shouldValidate: true },
      );
    }

    function toggleFeature(featureId: string) {
      const next = selectedFeatureIds.includes(featureId)
        ? selectedFeatureIds.filter((id) => id !== featureId)
        : [...selectedFeatureIds, featureId];
      createForm.setValue('featureIds', next);
    }

    return (
      <div className="space-y-1.5">
        <Label>
          Product Name <span className="text-destructive">*</span>
        </Label>
        <div className="space-y-3">
          {ids.map((productId, idx) => {
            const rowError = (formErrors.productFrontendIds as any)?.[idx]?.message as string | undefined;
            const otherSelected = ids.filter((_, i) => i !== idx).filter(Boolean);
            const isLast = idx === ids.length - 1;
            const productFeatures = getProductFeatures(productId);

            return (
              <div key={idx} className="space-y-1.5">
                {/* Dropdown row */}
                <div className="flex gap-1.5">
                  <div className="flex-1">
                    <Select value={productId} onValueChange={(v) => updateAt(idx, v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a product" />
                      </SelectTrigger>
                      <SelectContent>
                        {products
                          .filter((p) => !otherSelected.includes(p.id))
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {ids.length > 1 && (
                    <IconTooltipButton icon={X} tooltip="Remove product" onClick={() => removeRow(idx)} />
                  )}
                  {isLast && canAddMore && !!productId && (
                    <IconTooltipButton icon={Plus} tooltip="Add product" onClick={addRow} />
                  )}
                </div>
                {rowError && <p className="text-xs text-destructive">{rowError}</p>}

                {/* Inline features for this product */}
                {productId && (
                  featuresQuery.isLoading ? (
                    <p className="text-xs text-muted-foreground pl-1">Loading features…</p>
                  ) : productFeatures.length > 0 ? (
                    <div className="max-h-[180px] overflow-y-auto rounded-md border p-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        {productFeatures.map((feature) => (
                          <label
                            key={feature.id}
                            className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 transition-colors hover:bg-muted/50"
                          >
                            <input
                              type="checkbox"
                              checked={selectedFeatureIds.includes(feature.id)}
                              onChange={() => toggleFeature(feature.id)}
                              className="h-3.5 w-3.5 shrink-0 accent-primary"
                            />
                            <span className="text-xs font-medium leading-snug">{feature.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground pl-1">No features for this product.</p>
                  )
                )}
              </div>
            );
          })}
        </div>
        {(formErrors.productFrontendIds as any)?.message && (
          <p className="text-xs text-destructive">{(formErrors.productFrontendIds as any).message}</p>
        )}
      </div>
    );
  }

  // ---- Create mode render --------------------------------------------------

  if (mode === 'create') {
    const { register, watch, setValue, formState: { errors } } = createForm;

    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="flex h-[90vh] flex-col overflow-hidden sm:max-w-[700px]">
          <DialogHeader className="shrink-0">
            <DialogTitle>Create/Edit Package</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="flex min-h-0 flex-1 flex-col">
            {/* scrollable body — only this area scrolls if screen is very small */}
            <div className="min-h-0 flex-1 overflow-y-auto space-y-4 py-2 pr-1">
              {/* PLAN DETAILS */}
              <section>
                <SectionHeading>Package Details</SectionHeading>
                <div className="space-y-3">
                  <Field label="Package Name" htmlFor="c-name" required error={errors.name?.message}>
                    <Input id="c-name" placeholder="e.g. Basic" {...register('name')} />
                  </Field>
                  <ProductSelectorList />
                </div>
              </section>

              {/* DESCRIPTION */}
              <section>
                <Field label="Description" htmlFor="c-desc">
                  <Textarea
                    id="c-desc"
                    placeholder="Brief description of this package"
                    rows={1}
                    {...register('description')}
                  />
                </Field>
              </section>

              {/* PRICING */}
              <section>
                <SectionHeading>Pricing</SectionHeading>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Billing Cycle Options" required>
                    <Select
                      value={watch('billingCycle')}
                      onValueChange={(v) =>
                        setValue('billingCycle', v as CreateFormValues['billingCycle'], {
                          shouldValidate: true,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="monthly">Monthly only</SelectItem>
                        <SelectItem value="annual">Annual only</SelectItem>
                        <SelectItem value="both">Both</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Currency">
                    <Input
                      value="USD — US Dollar"
                      readOnly
                      className="bg-muted text-muted-foreground"
                    />
                  </Field>
                </div>
                <div className={`mt-3 grid gap-4 ${watch('billingCycle') === 'both' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {(watch('billingCycle') === 'monthly' || watch('billingCycle') === 'both') && (
                    <Field
                      label="Monthly Price (USD)"
                      htmlFor="c-mprice"
                      required
                      error={errors.monthlyPrice?.message}
                    >
                      <Input
                        id="c-mprice"
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder="e.g. 2400"
                        {...register('monthlyPrice')}
                      />
                    </Field>
                  )}
                  {(watch('billingCycle') === 'annual' || watch('billingCycle') === 'both') && (
                    <Field
                      label="Annual Price (USD)"
                      htmlFor="c-aprice"
                      error={errors.annualPrice?.message}
                    >
                      <Input
                        id="c-aprice"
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

              {/* USAGE LIMITS */}
              <section>
                <SectionHeading>Usage Limits</SectionHeading>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Metric Name" htmlFor="c-metric">
                    <Input
                      id="c-metric"
                      placeholder="e.g. ai_recruitment_credits"
                      {...register('metricName')}
                    />
                  </Field>
                  <Field label="Limit per Month" htmlFor="c-limit">
                    <Input
                      id="c-limit"
                      type="number"
                      min={0}
                      placeholder="e.g. 2000"
                      {...register('limitPerMonth')}
                    />
                  </Field>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-4">
                  <Field label="Overage Policy">
                    <Select
                      value={watch('overagePolicy') ?? ''}
                      onValueChange={(v) => setValue('overagePolicy', v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select policy" />
                      </SelectTrigger>
                      <SelectContent>
                        {OVERAGE_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Status">
                    <Select
                      value={watch('status')}
                      onValueChange={(v) =>
                        setValue('status', v as CreateFormValues['status'], { shouldValidate: true })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ACTIVE">Active</SelectItem>
                        <SelectItem value="INACTIVE">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </section>
            </div>

            {/* footer — always visible, never scrolls */}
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

  // ---- Edit mode render ----------------------------------------------------

  const { register, watch, setValue, formState: { errors } } = editForm;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex h-[90vh] flex-col overflow-hidden sm:max-w-[700px]">
        <DialogHeader className="shrink-0">
          <DialogTitle>Create/Edit Package</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleEdit} className="flex min-h-0 flex-1 flex-col">
          {/* scrollable body */}
          <div className="min-h-0 flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            {/* PLAN DETAILS */}
            <section>
              <SectionHeading>Package Details</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Package Name" htmlFor="e-name" required error={errors.name?.message}>
                  <Input id="e-name" placeholder="e.g. AI Standard" {...register('name')} />
                </Field>
                <Field label="Product Name">
                  <Input
                    value={
                      products.find((p) => p.id === plan?.productId || p.backendId === plan?.productId)?.name
                      ?? plan?.productId
                      ?? ''
                    }
                    readOnly
                    className="bg-muted text-muted-foreground"
                  />
                </Field>
              </div>
            </section>

            {/* PLAN FEATURES */}
            <section>
              <SectionHeading>Package Features</SectionHeading>
              <FeatureCheckboxes
                value={watch('featureIds') ?? []}
                onChange={(ids) => setValue('featureIds', ids)}
              />
            </section>

            {/* DESCRIPTION */}
            <section>
              <Field label="Description" htmlFor="e-desc">
                <Textarea
                  id="e-desc"
                  placeholder="Brief description of this plan"
                  rows={1}
                  {...register('description')}
                />
              </Field>
            </section>

            {/* PRICING */}
            <section>
              <SectionHeading>Pricing</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
                <Field
                  label={`Price (USD / ${plan?.planType === 'annual' ? 'yr' : 'mo'})`}
                  htmlFor="e-price"
                  required
                  error={errors.price?.message}
                >
                  <Input
                    id="e-price"
                    type="number"
                    min={0}
                    step={0.01}
                    placeholder="0.00"
                    {...register('price')}
                  />
                </Field>
                <Field label="Billing Type">
                  <Input
                    value={plan?.planType === 'annual' ? 'Annual' : 'Monthly'}
                    readOnly
                    className="bg-muted text-muted-foreground"
                  />
                </Field>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <Field label="Currency">
                  <Input
                    value="USD — US Dollar"
                    readOnly
                    className="bg-muted text-muted-foreground"
                  />
                </Field>
              </div>
            </section>

            {/* USAGE LIMITS */}
            <section>
              <SectionHeading>Usage Limits</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Metric Name" htmlFor="e-metric">
                  <Input
                    id="e-metric"
                    placeholder="e.g. ai_recruitment_credits"
                    {...register('metricName')}
                  />
                </Field>
                <Field label="Limit per Month" htmlFor="e-limit">
                  <Input
                    id="e-limit"
                    type="number"
                    min={0}
                    placeholder="e.g. 2000"
                    {...register('limitPerMonth')}
                  />
                </Field>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <Field label="Overage Policy">
                  <Select
                    value={watch('overagePolicy') ?? ''}
                    onValueChange={(v) => setValue('overagePolicy', v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select policy" />
                    </SelectTrigger>
                    <SelectContent>
                      {OVERAGE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Status">
                  <Select
                    value={watch('status')}
                    onValueChange={(v) =>
                      setValue('status', v as EditFormValues['status'], { shouldValidate: true })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="INACTIVE">Inactive</SelectItem>
                      <SelectItem value="ARCHIVED">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </section>
          </div>

          {/* footer — always visible, never scrolls */}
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
