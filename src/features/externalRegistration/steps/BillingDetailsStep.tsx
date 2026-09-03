import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { formatCurrency } from '@/lib/format';

import { useGetExternalProductsQuery } from '../api';
import { externalBillingSchema, type ExternalBillingCycle, type ExternalBillingFormInput } from '../schemas';
import type { PackageSelection, ProductsSelection } from '../types';

const CYCLE_LABEL: Record<ExternalBillingCycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  annual: 'Annual',
};

interface BillingDetailsStepProps {
  initial?: ExternalBillingFormInput;
  defaultBillingEmail?: string;
  products: ProductsSelection;
  pkg: PackageSelection;
  onSubmit: (values: ExternalBillingFormInput) => void;
  onBack: () => void;
}

export function BillingDetailsStep({ initial, defaultBillingEmail, products, pkg, onSubmit, onBack }: BillingDetailsStepProps) {
  const { data: productsList = [] } = useGetExternalProductsQuery();
  const productNames = useMemo(
    () =>
      products.backendProductIds
        .map((id) => productsList.find((p) => p.backendId === id)?.name)
        .filter(Boolean) as string[],
    [products.backendProductIds, productsList],
  );

  const { control, register, handleSubmit, formState: { errors } } = useForm<ExternalBillingFormInput>({
    resolver: zodResolver(externalBillingSchema),
    defaultValues: initial ?? { billingEmail: defaultBillingEmail ?? '' },
  });
  const isFormValid = useIsFormValid(control, externalBillingSchema);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <div className="space-y-1.5">
        <Label>Billing Email</Label>
        <Input type="email" placeholder="billing@company.com" aria-invalid={!!errors.billingEmail} {...register('billingEmail')} />
        {errors.billingEmail ? <p className="text-xs font-medium text-destructive">{errors.billingEmail.message}</p> : null}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 text-sm">
        <SummaryRow label="Selected Products" value={`${productNames.length > 0 ? productNames.join(', ') : '—'} + Funnel`} />
        <SummaryRow label="Package" value={pkg.packageName} />
        <SummaryRow label="Billing Cycle" value={CYCLE_LABEL[pkg.billingCycle]} />
        <SummaryRow label="Price" value={`${formatCurrency(pkg.price)}/${pkg.billingCycle === 'annual' ? 'yr' : pkg.billingCycle === 'weekly' ? 'wk' : 'mo'}`} />
        <SummaryRow label="Payment Provider" value="Stripe" />
        <SummaryRow label="Estimated Start" value="Upon activation" last />
      </div>

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={!isFormValid}>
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
