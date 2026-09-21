import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCreatePaymentLinkMutation } from '@/features/billing/paymentLinkApi';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { copyToClipboard } from '@/lib/clipboard';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PriceType } from '@/types/domain';

const RECURRING_OPTIONS = [
  { value: 'none', label: 'One-time' },
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
] as const;

const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
};

const customSchema = z.object({
  productName: z.string().min(1, 'Description is required').max(255),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  currency: z.string().length(3, 'Use a 3-letter code, e.g. usd'),
  recurringInterval: z.enum(['none', 'day', 'week', 'month', 'year']),
});

type CustomValues = z.infer<typeof customSchema>;

interface CreatePaymentLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreatePaymentLinkDialog({ open, onOpenChange }: CreatePaymentLinkDialogProps) {
  const dispatch = useAppDispatch();
  const [createPaymentLink, { isLoading }] = useCreatePaymentLinkMutation();
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<'package' | 'custom'>('package');
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [selectedPriceType, setSelectedPriceType] = useState<PriceType | null>(null);

  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesDropdownQuery();

  // Only packages with at least one active priced cycle are selectable — one
  // with none has nothing a payment link could actually charge.
  const availablePackages = useMemo(
    () =>
      packages
        .map((pkg) => ({
          pkg,
          cycles: pkg.pricing.filter((p) => p.priceValue > 0),
        }))
        .filter((entry) => entry.cycles.length > 0),
    [packages],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<CustomValues>({
    resolver: zodResolver(customSchema),
    defaultValues: {
      productName: '',
      amount: undefined,
      currency: 'usd',
      recurringInterval: 'none',
    },
  });

  useEffect(() => {
    if (!open) return;
    setResultUrl(null);
    setTab('package');
    setSelectedPackageId(null);
    setSelectedPriceType(null);
    reset({ productName: '', amount: undefined, currency: 'usd', recurringInterval: 'none' });
  }, [open, reset]);

  const onSubmitCustom = async (values: CustomValues) => {
    try {
      const result = await createPaymentLink({
        mode: 'custom',
        productName: values.productName,
        amountCents: Math.round(values.amount * 100),
        currency: values.currency,
        recurringInterval:
          values.recurringInterval === 'none' ? undefined : values.recurringInterval,
      }).unwrap();
      setResultUrl(result.url);
      dispatch(toastPushed({ variant: 'success', message: 'Payment link created.' }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not create payment link.' }));
    }
  };

  const handleCreatePackageLink = async () => {
    if (!selectedPackageId || !selectedPriceType) return;
    try {
      const result = await createPaymentLink({
        mode: 'package',
        packageId: selectedPackageId,
        priceType: selectedPriceType,
      }).unwrap();
      setResultUrl(result.url);
      dispatch(toastPushed({ variant: 'success', message: 'Payment link created.' }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not create payment link.' }));
    }
  };

  const copyUrl = () => {
    if (!resultUrl) return;
    copyToClipboard(resultUrl)
      .then(() => dispatch(toastPushed({ variant: 'success', message: 'Link copied.' })))
      .catch(() => dispatch(toastPushed({ variant: 'destructive', message: "Couldn't copy link." })));
  };

  const handleClose = (o: boolean) => {
    if (!o) setResultUrl(null);
    onOpenChange(o);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Payment Link</DialogTitle>
        </DialogHeader>

        {resultUrl ? (
          <div className="space-y-4 pt-1">
            <p className="text-sm text-muted-foreground">
              Share this link with anyone — no BM account required. Stripe hosts the checkout
              page.
            </p>
            <div className="flex items-center gap-1">
              <Input readOnly value={resultUrl} className="flex-1 font-mono text-xs" />
              <Button type="button" size="icon" variant="ghost" onClick={copyUrl}>
                <Copy className="h-4 w-4" />
                <span className="sr-only">Copy to clipboard</span>
              </Button>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" onClick={() => handleClose(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'package' | 'custom')} className="pt-1">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="package">Existing Package</TabsTrigger>
              <TabsTrigger value="custom">Custom Amount</TabsTrigger>
            </TabsList>

            <TabsContent value="package" className="space-y-4 pt-3">
              {packagesLoading ? (
                <div className="space-y-2">
                  {[0, 1].map((i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : availablePackages.length === 0 ? (
                <AppAlert
                  variant="warning"
                  description="No packages with active pricing are available yet. Create one from the Packages admin page first."
                />
              ) : (
                <div
                  className="max-h-72 space-y-2 overflow-y-auto"
                  role="radiogroup"
                  aria-label="Package options"
                >
                  {availablePackages.map(({ pkg, cycles }) => (
                    <div
                      key={pkg.id}
                      className={cn(
                        'rounded-lg border-2 p-3 transition',
                        selectedPackageId === pkg.id
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card',
                      )}
                    >
                      <div className="text-sm font-semibold">{pkg.name}</div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {cycles.map((c) => {
                          const isSelected =
                            selectedPackageId === pkg.id && selectedPriceType === c.priceType;
                          return (
                            <button
                              key={c.priceType}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              onClick={() => {
                                setSelectedPackageId(pkg.id);
                                setSelectedPriceType(c.priceType);
                              }}
                              className={cn(
                                'flex items-center justify-between rounded-md border-2 px-2 py-1.5 text-left text-xs transition',
                                isSelected
                                  ? 'border-primary bg-primary/10'
                                  : 'border-border bg-background hover:border-primary/40',
                              )}
                            >
                              <span>
                                <span className="font-medium">{PRICE_TYPE_LABEL[c.priceType]}</span>
                                <span className="ml-1 text-muted-foreground">
                                  {formatCurrency(c.priceValue)}
                                </span>
                              </span>
                              {isSelected ? <Check className="h-3 w-3 shrink-0" /> : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleCreatePackageLink}
                  disabled={isLoading || !selectedPackageId || !selectedPriceType}
                >
                  {isLoading ? 'Creating…' : 'Create Link'}
                </Button>
              </DialogFooter>
            </TabsContent>

            <TabsContent value="custom" className="pt-3">
              <form onSubmit={handleSubmit(onSubmitCustom)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cpl-product-name">
                    Description <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="cpl-product-name"
                    placeholder="e.g. Onboarding fee"
                    {...register('productName')}
                  />
                  {errors.productName && (
                    <p className="text-xs text-destructive">{errors.productName.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="cpl-amount">
                      Amount <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="cpl-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="500.00"
                      {...register('amount')}
                    />
                    {errors.amount && (
                      <p className="text-xs text-destructive">{errors.amount.message}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cpl-currency">
                      Currency <span className="text-destructive">*</span>
                    </Label>
                    <Input id="cpl-currency" placeholder="usd" {...register('currency')} />
                    {errors.currency && (
                      <p className="text-xs text-destructive">{errors.currency.message}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cpl-recurring">Billing</Label>
                  <Controller
                    name="recurringInterval"
                    control={control}
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="cpl-recurring">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RECURRING_OPTIONS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    disabled={isLoading}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isLoading}>
                    {isLoading ? 'Creating…' : 'Create Link'}
                  </Button>
                </DialogFooter>
              </form>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
