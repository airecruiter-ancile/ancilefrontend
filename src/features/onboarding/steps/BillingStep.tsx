import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { billingSchema, type BillingFormInput } from '../schemas';
import type { BillingSection } from '../types';
import { useIsFormValid } from '../useIsFormValid';

interface BillingStepProps {
  initial?: BillingSection;
  defaultBillingEmail?: string;
  planType?: 'weekly' | 'monthly' | 'annual';
  isSubmitting?: boolean;
  onSubmit: (values: BillingFormInput) => Promise<void>;
  onBack: () => void;
}

export function BillingStep({
  initial,
  defaultBillingEmail,
  planType,
  isSubmitting = false,
  onSubmit,
  onBack,
}: BillingStepProps) {
  const form = useForm<BillingFormInput>({
    resolver: zodResolver(billingSchema),
    defaultValues: {
      billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
      firstBillingDate:
        initial?.firstBillingDate ??
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      notes: initial?.notes ?? '',
    },
  });

  const { register, handleSubmit, control, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, billingSchema);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Billing configuration</h2>
        <p className="text-sm text-muted-foreground">
          Billing cycle is determined by the plan selected in the previous step.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {planType ? (
          <div className="space-y-1.5">
            <Label>Billing cycle</Label>
            <Input
              readOnly
              value={planType === 'annual' ? 'Annual' : planType === 'weekly' ? 'Weekly' : 'Monthly'}
              className="bg-muted"
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="billing-email">Billing email *</Label>
          <Input
            id="billing-email"
            type="email"
            placeholder="billing@company.com"
            disabled={isSubmitting}
            {...register('billingEmail')}
          />
          {errors.billingEmail ? (
            <p className="text-xs font-medium text-destructive">
              {errors.billingEmail.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="first-date">First billing date *</Label>
          <Input id="first-date" type="date" disabled={isSubmitting} {...register('firstBillingDate')} />
          {errors.firstBillingDate ? (
            <p className="text-xs font-medium text-destructive">
              {errors.firstBillingDate.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="currency">Currency</Label>
          <Input id="currency" readOnly value="USD — US Dollar" className="bg-muted" />
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <Label htmlFor="billing-notes">Billing notes (optional)</Label>
          <Textarea
            id="billing-notes"
            rows={3}
            placeholder="Any special billing instructions"
            disabled={isSubmitting}
            {...register('notes')}
          />
        </div>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          Back
        </Button>
        <Button type="submit" disabled={isSubmitting || !isFormValid}>
          {isSubmitting ? 'Saving…' : 'Next'}
        </Button>
      </div>
    </form>
  );
}
