import { useState, type ReactNode } from 'react';

import { useAppDispatch } from '@/app/hooks';
import {
  downloadInvoicePdf,
  useRetryFailedPaymentMutation,
  useSendInvoiceMutation,
} from '@/features/billing/api';
import {
  downloadPaymentLinkInvoicePdf,
  useSendPaymentLinkInvoiceMutation,
  type PaymentLinkListItem,
} from '@/features/billing/paymentLinkApi';
import { RefundInvoiceDialog } from '@/features/billing/RefundInvoiceDialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import type { Invoice } from '@/types/domain';

import { shortInvoiceNumber } from './billingDisplay';

export interface InvoiceActions {
  /** The invoice being sent / downloaded, and which. */
  busy: { id: string; action: 'send' | 'download' } | null;
  retrying: boolean;
  send: (invoice: Invoice) => Promise<void>;
  retry: (invoice: Invoice) => Promise<void>;
  download: (invoice: Invoice) => Promise<void>;
  /** Opens the Refund dialog for it. */
  refund: (invoice: Invoice) => void;
  /** The same for a paid payment link's Stripe invoice (no BM invoice). */
  sendLinkInvoice: (link: PaymentLinkListItem) => Promise<void>;
  downloadLinkInvoice: (link: PaymentLinkListItem) => Promise<void>;
  refundLinkInvoice: (link: PaymentLinkListItem) => void;
  /** The Refund dialog — render it once next to the rows. */
  refundDialog: ReactNode;
}

/**
 * An invoice's actions — Send (email with the PDF), Download PDF, Retry a
 * failed payment, Refund a paid one — with their toasts. Billing's Invoice
 * history menu and a client's Billing tab share them.
 */
export function useInvoiceActions(): InvoiceActions {
  const dispatch = useAppDispatch();
  const [refundTarget, setRefundTarget] = useState<Invoice | null>(null);
  const [refundLink, setRefundLink] = useState<PaymentLinkListItem | null>(null);
  const [sendLinkInvoiceMutation] = useSendPaymentLinkInvoiceMutation();
  const [retryFailedPayment, { isLoading: retrying }] = useRetryFailedPaymentMutation();
  const [sendInvoice] = useSendInvoiceMutation();
  const [busy, setBusy] = useState<InvoiceActions['busy']>(null);

  const send = async (invoice: Invoice) => {
    setBusy({ id: invoice.id, action: 'send' });
    try {
      const { sentTo } = await sendInvoice({ invoiceId: invoice.id }).unwrap();
      const number = shortInvoiceNumber(invoice.number) ?? 'Invoice';
      dispatch(
        toastPushed({ variant: 'success', message: `${number} sent to ${sentTo.join(' and ')}.` }),
      );
    } catch (err) {
      const error = parseApiError(err, 'Could not send the invoice.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    } finally {
      setBusy(null);
    }
  };

  const retry = async (invoice: Invoice) => {
    try {
      await retryFailedPayment({ invoiceId: invoice.id }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${invoice.id} payment retry succeeded.`,
        }),
      );
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Payment retry failed.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  const download = async (invoice: Invoice) => {
    setBusy({ id: invoice.id, action: 'download' });
    try {
      saveBlob(await downloadInvoicePdf(invoice.id), `${invoice.number ?? `invoice-${invoice.id}`}.pdf`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoice PDF.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setBusy(null);
    }
  };

  const sendLinkInvoice = async (link: PaymentLinkListItem) => {
    setBusy({ id: link.id, action: 'send' });
    try {
      const { sentTo } = await sendLinkInvoiceMutation(link.id).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${link.invoice?.number ?? 'Invoice'} sent to ${sentTo.join(' and ')}.`,
        }),
      );
    } catch (err) {
      const error = parseApiError(err, 'Could not send the invoice.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    } finally {
      setBusy(null);
    }
  };

  const downloadLinkInvoice = async (link: PaymentLinkListItem) => {
    setBusy({ id: link.id, action: 'download' });
    try {
      saveBlob(await downloadPaymentLinkInvoicePdf(link.id), `${link.invoice?.number ?? 'invoice'}.pdf`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoice PDF.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setBusy(null);
    }
  };

  const refundDialog = (
    <RefundInvoiceDialog
      invoice={refundTarget}
      paymentLink={refundLink}
      open={refundTarget !== null || refundLink !== null}
      onOpenChange={(open) => {
        if (!open) {
          setRefundTarget(null);
          setRefundLink(null);
        }
      }}
    />
  );

  return {
    busy,
    retrying,
    send,
    retry,
    download,
    refund: setRefundTarget,
    sendLinkInvoice,
    downloadLinkInvoice,
    refundLinkInvoice: setRefundLink,
    refundDialog,
  };
}

/** Saves a downloaded file under `filename`. */
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
