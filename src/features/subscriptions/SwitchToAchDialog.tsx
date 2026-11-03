import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { achSchema, type AchFormInput } from '@/features/onboarding/schemas';
import { useSwitchToAchMutation } from '@/features/subscriptions/api';
import { LifecycleRuleList } from '@/features/subscriptions/LifecycleRuleList';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { formatCurrencyExact, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Subscription } from '@/types/domain';

interface SwitchToAchDialogProps {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EMPTY_BANK: AchFormInput = {
  accountHolderName: '',
  routingNumber: '',
  accountNumber: '',
  accountType: 'checking',
};

/**
 * Card -> offline ACH for a client. Every card-billed subscription the
 * client holds switches together (the payment method is the client's): the
 * card stops being charged, the current paid period is untouched, and from
 * the next billing date renewals are the ACH price — no card processing fee
 * — collected offline like every other ACH client. Same bank fields and
 * validation as onboarding's ACH payment step; the backend keeps only the
 * masked account.
 */
export function SwitchToAchDialog({ subscription, open, onOpenChange }: SwitchToAchDialogProps) {
  const dispatch = useAppDispatch();
  const [switchToAch, { isLoading }] = useSwitchToAchMutation();

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<AchFormInput>({
    resolver: zodResolver(achSchema),
    defaultValues: EMPTY_BANK,
  });

  useEffect(() => {
    if (!open) {
      reset(EMPTY_BANK);
    }
  }, [open, reset]);

  const onSubmit = async (values: AchFormInput) => {
    if (!subscription) return;
    try {
      await switchToAch({ id: subscription.id, ...values }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${subscription.clientName} now pays by ACH •••${values.accountNumber.slice(-4)}. The card won't be charged again.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const parsed = parseApiError(err, 'Could not switch the payment method to ACH.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const b = subscription?.amountBreakdown;
  const unit = subscription?.billingCycle ?? 'cycle';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Switch payment method to ACH</DialogTitle>
          <DialogDescription>
            Applies to every card-billed subscription {subscription?.clientName ?? 'this client'}{' '}
            holds. The card is no longer charged; renewals are billed by ACH from the next billing
            date and collected offline.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <LifecycleRuleList
            rows={[
              { label: 'Current paid period', value: 'Unchanged — nothing charged today' },
              {
                label: 'ACH billing starts',
                value: subscription?.nextBillingDate
                  ? formatDate(subscription.nextBillingDate)
                  : 'Next billing date',
              },
              ...(b
                ? [
                    {
                      label: `${subscription?.planName ?? 'Package'} per ${unit}`,
                      value: `${formatCurrencyExact(b.recurringTotal)} → ${formatCurrencyExact(b.packagePrice)}`,
                    },
                  ]
                : []),
              { label: 'Card processing fee', value: 'No longer charged' },
            ]}
          />

          <div className="space-y-1.5">
            <Label htmlFor="switch-ach-holder">
              Account Holder Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="switch-ach-holder"
              placeholder="Full legal name on account"
              aria-invalid={Boolean(errors.accountHolderName)}
              {...register('accountHolderName')}
            />
            {errors.accountHolderName ? (
              <p className="text-xs font-medium text-destructive">
                {errors.accountHolderName.message}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="switch-ach-routing">
                Routing Number <span className="text-destructive">*</span>
              </Label>
              <Input
                id="switch-ach-routing"
                placeholder="9-digit ABA number"
                inputMode="numeric"
                maxLength={9}
                aria-invalid={Boolean(errors.routingNumber)}
                {...register('routingNumber', {
                  onChange: (e) => setValue('routingNumber', e.target.value.replace(/\D/g, '')),
                })}
              />
              {errors.routingNumber ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.routingNumber.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="switch-ach-account">
                Account Number <span className="text-destructive">*</span>
              </Label>
              <Input
                id="switch-ach-account"
                placeholder="Account number"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={Boolean(errors.accountNumber)}
                {...register('accountNumber', {
                  onChange: (e) => setValue('accountNumber', e.target.value.replace(/\D/g, '')),
                })}
              />
              {errors.accountNumber ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.accountNumber.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Account Type</Label>
            <Controller
              name="accountType"
              control={control}
              render={({ field }) => (
                <div className="flex gap-3">
                  {(['checking', 'savings'] as const).map((type) => (
                    <label
                      key={type}
                      className={cn(
                        'flex flex-1 cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2.5 text-sm font-medium capitalize transition-all',
                        field.value === type
                          ? 'border-primary bg-primary/5 text-primary'
                          : 'border-input text-foreground hover:bg-muted/50',
                      )}
                    >
                      <input
                        type="radio"
                        name="switch-ach-account-type"
                        value={type}
                        checked={field.value === type}
                        onChange={() => field.onChange(type)}
                        className="sr-only"
                      />
                      <span
                        className={cn(
                          'h-3.5 w-3.5 rounded-full border-2 transition-colors',
                          field.value === type
                            ? 'border-primary bg-primary'
                            : 'border-muted-foreground/40 bg-background',
                        )}
                      />
                      {type}
                    </label>
                  ))}
                </div>
              )}
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Only the last 4 digits of the account are stored. The client is emailed a confirmation.
          </p>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Switching…' : 'Switch to ACH'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
