import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useCreateCouponMutation,
  useGetCouponsQuery,
  type Coupon,
} from '@/features/billing/paymentLinkApi';
import { couponAppliesTo, describeCoupon } from '@/features/billing/paymentLinkPreview';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

const NO_COUPON = 'none';

const newCouponSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(40, 'At most 40 characters'),
    kind: z.enum(['percent', 'amount']),
    value: z.coerce.number().positive('Must be greater than 0'),
    duration: z.enum(['once', 'repeating', 'forever']),
    // Blank (or never shown) is no months — only `repeating` needs them.
    months: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.coerce.number().int().min(1, 'At least 1').max(36, 'At most 36').optional(),
    ),
  })
  .refine((v) => v.kind !== 'percent' || v.value <= 100, {
    path: ['value'],
    message: 'At most 100%',
  })
  .refine((v) => v.duration !== 'repeating' || (v.months !== undefined && v.months >= 1), {
    path: ['months'],
    message: 'How many months?',
  });

type NewCouponValues = z.infer<typeof newCouponSchema>;

/**
 * The link's coupon — one of Stripe's coupons, or a new one made here
 * (a % or an amount off; for a recurring payment, the first payment only,
 * a number of months, or every payment). An amount off in another currency
 * than the link's can't be picked.
 */
export function PaymentLinkCouponField({
  value,
  onChange,
  currency,
  recurring,
  oneTimeOnly = false,
  label = 'Coupon',
}: {
  value: string | null;
  onChange: (coupon: Coupon | null) => void;
  currency: string;
  recurring: boolean;
  /** Only one-time coupons, and a new one is always one-time (a subscription's next billing). */
  oneTimeOnly?: boolean;
  label?: string;
}) {
  const { data: allCoupons = [], isLoading, isError, refetch } = useGetCouponsQuery();
  const coupons = oneTimeOnly ? allCoupons.filter((c) => c.duration === 'once') : allCoupons;
  const [creating, setCreating] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="cpl-coupon">{label}</Label>
        {!creating ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setCreating(true)}
          >
            <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
            New coupon
          </Button>
        ) : null}
      </div>
      {isError ? (
        <div className="flex items-center justify-between rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          Couldn't load coupons from Stripe.
          <Button type="button" variant="ghost" size="sm" onClick={() => void refetch()}>
            <RotateCw className="mr-1 h-3.5 w-3.5" aria-hidden />
            Retry
          </Button>
        </div>
      ) : (
        <Select
          value={value ?? NO_COUPON}
          onValueChange={(v) => onChange(v === NO_COUPON ? null : (coupons.find((c) => c.id === v) ?? null))}
          disabled={isLoading}
        >
          <SelectTrigger id="cpl-coupon">
            <SelectValue placeholder={isLoading ? 'Loading coupons…' : 'No coupon'} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_COUPON}>No coupon</SelectItem>
            {coupons.map((coupon) => (
              <SelectItem
                key={coupon.id}
                value={coupon.id}
                disabled={!couponAppliesTo(coupon, currency)}
              >
                {coupon.name ?? coupon.id} — {describeCoupon(coupon)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {creating ? (
        <NewCouponForm
          currency={currency}
          recurring={recurring}
          oneTimeOnly={oneTimeOnly}
          onCancel={() => setCreating(false)}
          onCreated={(coupon) => {
            setCreating(false);
            onChange(coupon);
          }}
        />
      ) : null}
    </div>
  );
}

function NewCouponForm({
  currency,
  recurring,
  oneTimeOnly,
  onCancel,
  onCreated,
}: {
  currency: string;
  recurring: boolean;
  oneTimeOnly: boolean;
  onCancel: () => void;
  onCreated: (coupon: Coupon) => void;
}) {
  const dispatch = useAppDispatch();
  const [createCoupon, { isLoading }] = useCreateCouponMutation();
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<NewCouponValues>({
    resolver: zodResolver(newCouponSchema),
    defaultValues: { name: '', kind: 'percent', value: undefined, duration: 'once', months: undefined },
  });
  const kind = watch('kind');
  const duration = watch('duration');

  const onSubmit = async (values: NewCouponValues) => {
    try {
      const coupon = await createCoupon({
        name: values.name,
        duration: values.duration,
        ...(values.duration === 'repeating' && { durationInMonths: values.months }),
        ...(values.kind === 'percent'
          ? { percentOff: values.value }
          : { amountOffCents: Math.round(values.value * 100), currency }),
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `Coupon "${values.name}" created.` }));
      onCreated(coupon);
    } catch (err) {
      const error = parseApiError(err, 'Could not create the coupon.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    }
  };

  return (
    <form
      onSubmit={(e) => {
        // Not the dialog's own form — keep this submit from bubbling up.
        e.stopPropagation();
        void handleSubmit(onSubmit)(e);
      }}
      className="space-y-3 rounded-lg border bg-muted/40 p-3"
      aria-label="New coupon"
    >
      <div className="space-y-1.5">
        <Label htmlFor="cpl-coupon-name">Name</Label>
        <Input
          id="cpl-coupon-name"
          placeholder="e.g. Winter 20% off"
          aria-invalid={!!errors.name}
          {...register('name')}
        />
        {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="cpl-coupon-kind">Discount</Label>
          <Controller
            name="kind"
            control={control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="cpl-coupon-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">% off</SelectItem>
                  <SelectItem value="amount">Amount off ({currency.toUpperCase()})</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cpl-coupon-value">{kind === 'percent' ? 'Percent' : 'Amount'}</Label>
          <Input
            id="cpl-coupon-value"
            type="number"
            step="0.01"
            min="0.01"
            placeholder={kind === 'percent' ? '20' : '50.00'}
            aria-invalid={!!errors.value}
            {...register('value')}
          />
          {errors.value && <p className="text-xs text-destructive">{errors.value.message}</p>}
        </div>
      </div>
      {oneTimeOnly ? (
        <p className="text-xs text-muted-foreground">
          One-time: it comes off the next billing only.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className={duration === 'repeating' ? 'space-y-1.5' : 'col-span-2 space-y-1.5'}>
            <Label htmlFor="cpl-coupon-duration">Applies to</Label>
            <Controller
              name="duration"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="cpl-coupon-duration">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="once">{recurring ? 'First payment only' : 'This payment'}</SelectItem>
                    <SelectItem value="repeating">A number of months</SelectItem>
                    <SelectItem value="forever">Every payment</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>
          {duration === 'repeating' ? (
            <div className="space-y-1.5">
              <Label htmlFor="cpl-coupon-months">Months</Label>
              <Input
                id="cpl-coupon-months"
                type="number"
                min="1"
                max="36"
                placeholder="3"
                aria-invalid={!!errors.months}
                {...register('months')}
              />
              {errors.months && <p className="text-xs text-destructive">{errors.months.message}</p>}
            </div>
          ) : null}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isLoading}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isLoading}>
          {isLoading ? 'Creating…' : 'Create coupon'}
        </Button>
      </div>
    </form>
  );
}
