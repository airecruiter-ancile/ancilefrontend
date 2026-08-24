import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';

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
import { Textarea } from '@/components/ui/textarea';

import { billingSchema, type BillingFormInput } from '../schemas';
import type { BillingSection } from '../types';

interface BillingStepProps {
  initial?: BillingSection;
  defaultBillingEmail?: string;
  onSubmit: (values: BillingFormInput) => void;
  onBack: () => void;
}

export function BillingStep({
  initial,
  defaultBillingEmail,
  onSubmit,
  onBack,
}: BillingStepProps) {
  const form = useForm<BillingFormInput>({
    resolver: zodResolver(billingSchema),
    defaultValues: {
      cycle: initial?.cycle ?? 'monthly',
      billingEmail: initial?.billingEmail ?? defaultBillingEmail ?? '',
      firstBillingDate:
        initial?.firstBillingDate ??
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      notes: initial?.notes ?? '',
    },
  });

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = form;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Billing configuration</h2>
        <p className="text-sm text-muted-foreground">
          Monthly or annual cycle; USD only in Phase 1 (BRD §17 defers
          multi-currency).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cycle">Billing cycle *</Label>
          <Controller
            name="cycle"
            control={control}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="cycle">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="annual">Annual (~15% discount)</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          {errors.cycle ? (
            <p className="text-xs font-medium text-destructive">
              {errors.cycle.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="billing-email">Billing email *</Label>
          <Input
            id="billing-email"
            type="email"
            placeholder="billing@company.com"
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
          <Input id="first-date" type="date" {...register('firstBillingDate')} />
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
            {...register('notes')}
          />
        </div>
      </div>

      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit">Next: Payment</Button>
      </div>
    </form>
  );
}
