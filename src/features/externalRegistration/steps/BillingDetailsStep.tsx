import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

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
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';

import { EXTERNAL_BILLING_CYCLES, externalBillingSchema, type ExternalBillingCycle, type ExternalBillingFormInput } from '../schemas';
import type { ProductSelection } from '../types';

const CYCLE_LABEL: Record<ExternalBillingCycle, string> = {
  weekly: 'Weekly Billing',
  monthly: 'Monthly Billing',
  annual: 'Annual Billing',
};

const CYCLE_TO_PRICE_TYPE: Record<ExternalBillingCycle, 'WEEKLY' | 'MONTHLY' | 'YEARLY'> = {
  weekly: 'WEEKLY',
  monthly: 'MONTHLY',
  annual: 'YEARLY',
};

interface BillingDetailsStepProps {
  initial?: ExternalBillingFormInput;
  defaultBillingEmail?: string;
  product: ProductSelection;
  onSubmit: (values: ExternalBillingFormInput) => void;
  onBack: () => void;
}

export function BillingDetailsStep({ initial, defaultBillingEmail, product, onSubmit, onBack }: BillingDetailsStepProps) {
  const availableCycles = useMemo(
    () => EXTERNAL_BILLING_CYCLES.filter((c) => product.pricing.some((p) => p.priceType === CYCLE_TO_PRICE_TYPE[c] && p.priceValue > 0)),
    [product.pricing],
  );

  const { control, register, handleSubmit, formState: { errors } } = useForm<ExternalBillingFormInput>({
    resolver: zodResolver(externalBillingSchema),
    defaultValues: initial ?? {
      billingCycle: availableCycles[0] ?? 'monthly',
      billingEmail: defaultBillingEmail ?? '',
    },
  });
  const isFormValid = useIsFormValid(control, externalBillingSchema);
  const billingCycle = useWatch({ control, name: 'billingCycle' }) as ExternalBillingCycle;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="space-y-1.5">
        <Label>Billing Cycle</Label>
        <Controller
          name="billingCycle"
          control={control}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableCycles.map((c) => (
                  <SelectItem key={c} value={c}>{CYCLE_LABEL[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="space-y-1.5">
        <Label>Billing Email</Label>
        <Input type="email" placeholder="billing@company.com" aria-invalid={!!errors.billingEmail} {...register('billingEmail')} />
        {errors.billingEmail ? <p className="text-xs font-medium text-destructive">{errors.billingEmail.message}</p> : null}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 text-sm">
        <SummaryRow label="Selected Product" value={`${product.productName} + Funnel`} />
        <SummaryRow label="Billing Cycle" value={CYCLE_LABEL[billingCycle].replace(' Billing', '')} />
        <SummaryRow label="Payment Provider" value="Stripe" />
        <SummaryRow label="Estimated Start" value="Upon activation" last />
      </div>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={!isFormValid || availableCycles.length === 0}>
          Continue to Payment
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}

function SummaryRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <div className={`flex justify-between px-4 py-3 ${last ? '' : 'border-b border-slate-200'}`}>
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold text-slate-900">{value}</span>
    </div>
  );
}
