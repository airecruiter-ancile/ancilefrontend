import { zodResolver } from '@hookform/resolvers/zod';
import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import { useCreatePaymentLinkMutation } from '@/features/billing/paymentLinkApi';
import { toastPushed } from '@/features/ui/toastSlice';

const RECURRING_OPTIONS = [
  { value: 'none', label: 'One-time' },
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
] as const;

const schema = z.object({
  productName: z.string().min(1, 'Description is required').max(255),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  currency: z.string().length(3, 'Use a 3-letter code, e.g. usd'),
  recurringInterval: z.enum(['none', 'day', 'week', 'month', 'year']),
});

type Values = z.infer<typeof schema>;

interface CreatePaymentLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreatePaymentLinkDialog({ open, onOpenChange }: CreatePaymentLinkDialogProps) {
  const dispatch = useAppDispatch();
  const [createPaymentLink, { isLoading }] = useCreatePaymentLinkMutation();
  const [resultUrl, setResultUrl] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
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
    reset({ productName: '', amount: undefined, currency: 'usd', recurringInterval: 'none' });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    try {
      const result = await createPaymentLink({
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

  const copyUrl = () => {
    if (!resultUrl) return;
    navigator.clipboard
      .writeText(resultUrl)
      .then(() => dispatch(toastPushed({ variant: 'success', message: 'Link copied.' })));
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
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">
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
        )}
      </DialogContent>
    </Dialog>
  );
}
