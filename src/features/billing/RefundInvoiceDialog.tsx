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
  useRefundPaymentLinkInvoiceMutation,
  type PaymentLinkListItem,
} from '@/features/billing/paymentLinkApi';
import {
  refundInvoiceSchema,
  type RefundInvoiceInput,
} from '@/features/billing/schemas';
import { toastPushed } from '@/features/ui/toastSlice';
import { formatCurrencyExact } from '@/lib/format';
import { REFUND_REASON_LABEL, REFUND_REASONS, type Invoice } from '@/types/domain';

interface RefundInvoiceDialogProps {
  invoice: Invoice | null;
  /** Or a paid payment link's Stripe invoice (one with no BM invoice). */
  paymentLink?: PaymentLinkListItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RefundInvoiceDialog({
  invoice,
  paymentLink = null,
  open,
  onOpenChange,
}: RefundInvoiceDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [refundInvoice, { isLoading: refundingInvoice }] = useRefundInvoiceMutation();
  const [refundLink, { isLoading: refundingLink }] = useRefundPaymentLinkInvoiceMutation();
  const isLoading = refundingInvoice || refundingLink;
  // What's refunded, as the form shows it.
  const target = invoice
    ? { label: invoice.id, clientName: invoice.clientName, total: invoice.amount }
    : paymentLink
      ? {
          label: paymentLink.invoice?.number ?? 'Stripe invoice',
          clientName: paymentLink.description,
          total: (paymentLink.amountDueCents ?? 0) / 100,
        }
      : null;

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
    if (open && target) {
      reset({ amount: target.total, reason: 'client_request', notes: '' });
    }
    // `target` is derived from these two.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice, paymentLink, reset]);

  const onSubmit = async (values: RefundInvoiceInput) => {
    if (!target) return;
    try {
      if (invoice) {
        await refundInvoice({
          invoiceId: invoice.id,
          amount: values.amount,
          reason: values.reason,
          notes: values.notes,
          actor: session?.displayName ?? 'Unknown user',
        }).unwrap();
      } else if (paymentLink) {
        await refundLink({
          id: paymentLink.id,
          amount: values.amount,
          reason: values.reason,
          ...(values.notes ? { notes: values.notes } : {}),
        }).unwrap();
      }
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Refunded ${target.label} · ${formatCurrencyExact(values.amount)}. Stripe refund initiated.`,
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
      <DialogContent className="sm:max-w-lg">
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
              {target?.label ?? <EmptyValue />} · {target?.clientName ?? <EmptyValue />}
            </div>
            <div className="text-muted-foreground">
              Invoice total:{' '}
              {target ? formatCurrencyExact(target.total) : <EmptyValue />}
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
