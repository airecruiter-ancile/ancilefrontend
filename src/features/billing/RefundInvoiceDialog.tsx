import { zodResolver } from '@hookform/resolvers/zod';
import { AlertOctagon } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { EmptyValue } from '@/components/EmptyValue';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { useRefundInvoiceMutation } from '@/features/billing/api';
import {
  refundInvoiceSchema,
  type RefundInvoiceInput,
} from '@/features/billing/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrency } from '@/lib/format';
import { REFUND_REASON_LABEL, REFUND_REASONS, type Invoice } from '@/types/domain';

interface RefundInvoiceDialogProps {
  invoice: Invoice | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RefundInvoiceDialog({
  invoice,
  open,
  onOpenChange,
}: RefundInvoiceDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [refundInvoice, { isLoading }] = useRefundInvoiceMutation();

  const form = useForm<RefundInvoiceInput>({
    resolver: zodResolver(refundInvoiceSchema),
    defaultValues: { amount: 0, reason: 'client_request', notes: '' },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (open && invoice) {
      reset({ amount: invoice.amount, reason: 'client_request', notes: '' });
    }
  }, [open, invoice, reset]);

  const onSubmit = async (values: RefundInvoiceInput) => {
    if (!invoice) return;
    try {
      await refundInvoice({
        invoiceId: invoice.id,
        amount: values.amount,
        reason: values.reason,
        notes: values.notes,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Refunded ${invoice.id} · ${formatCurrency(values.amount)}. Stripe refund initiated.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Refund could not be issued.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Issue refund</DialogTitle>
          <DialogDescription>
            Refunds are processed by Stripe. Partial refunds are permitted up
            to the invoice total. The reason is written to the audit log.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          <div className="flex items-start gap-2">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>Refunds cannot be undone from BM. Stripe will surface the movement in the client's account within seconds.</div>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
            <div className="font-medium">
              {invoice?.id ?? <EmptyValue />} · {invoice?.clientName ?? <EmptyValue />}
            </div>
            <div className="text-muted-foreground">
              Invoice total:{' '}
              {invoice ? formatCurrency(invoice.amount) : <EmptyValue />}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="refund-amount">Refund amount (USD)</Label>
            <Input
              id="refund-amount"
              type="number"
              step="0.01"
              min="0"
              {...register('amount')}
            />
            {errors.amount ? (
              <p className="text-xs font-medium text-destructive">
                {errors.amount.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="refund-reason">Reason</Label>
            <Controller
              name="reason"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="refund-reason">
                    <SelectValue placeholder="Select a reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {REFUND_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {REFUND_REASON_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.reason ? (
              <p className="text-xs font-medium text-destructive">
                {errors.reason.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="refund-notes">Notes (optional)</Label>
            <Textarea
              id="refund-notes"
              rows={3}
              placeholder="Any context for the audit trail"
              {...register('notes')}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={isLoading}>
              {isLoading ? 'Refunding…' : 'Issue refund'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
