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
  useGetFeaturesQuery,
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
    productFrontendId: z.string().min(1, 'Please select a product'),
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
      productFrontendId: '',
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
  // Watch product selection so we can fetch features for the selected product.
  // Call the hook unconditionally (Rules of Hooks), skip when dialog is closed
  // or no product is chosen — this prevents unnecessary network requests.

  const selectedProductFrontendId = createForm.watch('productFrontendId');

  const featureProductNumericId =
    mode === 'create'
      ? (products.find((p) => p.id === selectedProductFrontendId)?.numericId ?? 0)
      : (products.find((p) => p.id === plan.productId)?.numericId ?? 0);

  const featuresQuery = useGetFeaturesQuery(featureProductNumericId, {
    skip: !open || !featureProductNumericId,
  });

  const features = featuresQuery.data ?? [];

  // ---- Reset on open --------------------------------------------------------

  useEffect(() => {
    if (!open) return;
    if (mode === 'create') {
      createForm.reset({
        mode: 'create',
        name: '',
        productFrontendId: '',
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
    const product = products.find((p) => p.id === values.productFrontendId);
    if (!product) return;

    const planTypesToCreate: Array<'MONTHLY' | 'ANNUAL'> =
      values.billingCycle === 'both'
        ? ['MONTHLY', 'ANNUAL']
        : values.billingCycle === 'annual'
          ? ['ANNUAL']
          : ['MONTHLY'];

    try {
      for (const planType of planTypesToCreate) {
        const price = planType === 'MONTHLY' ? (values.monthlyPrice ?? 0) : (values.annualPrice ?? 0);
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
      dispatch(toastPushed({ variant: 'success', message: 'Plan created successfully.' }));
      onClose();
    } catch {
      dispatch(toastPushed({ variant: 'error', message: 'Failed to create plan. Please try again.' }));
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
      dispatch(toastPushed({ variant: 'error', message: 'Failed to update plan. Please try again.' }));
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
    if (!featureProductNumericId) {
      return (
        <p className="text-xs text-muted-foreground">Select a product to see available features.</p>
      );
    }
    if (features.length === 0) {
      return <p className="text-xs text-muted-foreground">No features defined for this product.</p>;
    }
    return (
      <div className="grid grid-cols-2 gap-2">
        {features.map((feature) => {
          const checked = value.includes(feature.id);
          return (
            <label
              key={feature.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors hover:bg-muted/50"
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
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium leading-none">{feature.name}</p>
                {feature.description && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {feature.description}
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </div>
    );
  }

  // ---- Create mode render --------------------------------------------------

  if (mode === 'create') {
    const { register, watch, setValue, formState: { errors } } = createForm;

    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle>Create / Edit Plan</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="mt-2 space-y-6">
            {/* PLAN DETAILS */}
            <section>
              <SectionHeading>Plan Details</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Plan Name" htmlFor="c-name" required error={errors.name?.message}>
                  <Input id="c-name" placeholder="e.g. AI Standard" {...register('name')} />
                </Field>
                <Field label="Associated Product" required error={errors.productFrontendId?.message}>
                  <Select
                    value={watch('productFrontendId')}
                    onValueChange={(v) =>
                      setValue('productFrontendId', v, { shouldValidate: true })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a product" />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="mt-4">
                <Field label="Description" htmlFor="c-desc">
                  <Textarea
                    id="c-desc"
                    placeholder="Brief description of this plan"
                    rows={2}
                    {...register('description')}
                  />
                </Field>
              </div>
            </section>

            {/* PRICING */}
            <section>
              <SectionHeading>Pricing</SectionHeading>
              <div className="grid grid-cols-2 gap-4">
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
                <Field label="Annual Price (USD)" htmlFor="c-aprice" error={errors.annualPrice?.message}>
                  <Input
                    id="c-aprice"
                    type="number"
                    min={0}
                    step={0.01}
                    placeholder="e.g. 24480"
                    {...register('annualPrice')}
                  />
                </Field>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4">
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
              <div className="mt-4 grid grid-cols-2 gap-4">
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

            {/* PLAN FEATURES */}
            <section>
              <SectionHeading>Plan Features</SectionHeading>
              <FeatureCheckboxes
                value={watch('featureIds') ?? []}
                onChange={(ids) => setValue('featureIds', ids)}
              />
            </section>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving…' : 'Save Plan'}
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
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[700px]">
        <DialogHeader>
          <DialogTitle>Create / Edit Plan</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleEdit} className="mt-2 space-y-6">
          {/* PLAN DETAILS */}
          <section>
            <SectionHeading>Plan Details</SectionHeading>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Plan Name" htmlFor="e-name" required error={errors.name?.message}>
                <Input id="e-name" placeholder="e.g. AI Standard" {...register('name')} />
              </Field>
              <Field label="Associated Product">
                <Input
                  value={products.find((p) => p.id === plan?.productId)?.name ?? plan?.productId ?? ''}
                  readOnly
                  className="bg-muted text-muted-foreground"
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Description" htmlFor="e-desc">
                <Textarea
                  id="e-desc"
                  placeholder="Brief description of this plan"
                  rows={2}
                  {...register('description')}
                />
              </Field>
            </div>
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
            <div className="mt-4 grid grid-cols-2 gap-4">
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
            <div className="mt-4 grid grid-cols-2 gap-4">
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

          {/* PLAN FEATURES */}
          <section>
            <SectionHeading>Plan Features</SectionHeading>
            <FeatureCheckboxes
              value={watch('featureIds') ?? []}
              onChange={(ids) => setValue('featureIds', ids)}
            />
          </section>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save Plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
