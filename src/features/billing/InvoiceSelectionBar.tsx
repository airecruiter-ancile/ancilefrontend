import { FileDown, Send, X } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import { downloadInvoicesPdf, useSendInvoicesMutation } from '@/features/billing/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';

/** As many as the backend takes at once (Send / Download several). */
export const MAX_PICKED_INVOICES = 50;

/**
 * The bar over an invoice table while invoices are ticked: Send (one email
 * per client, each with its invoice PDFs) and Download PDFs (all as one
 * PDF) — Billing's Invoice history and a client's Billing tab.
 */
export function InvoiceSelectionBar({
  picked,
  onClear,
  allowDownload = true,
}: {
  picked: ReadonlySet<string>;
  onClear: () => void;
  /** Download PDFs — off where invoices aren't downloaded (a client's All activity). */
  allowDownload?: boolean;
}) {
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState<'send' | 'download' | null>(null);
  const [sendInvoices] = useSendInvoicesMutation();
  const tooMany = picked.size > MAX_PICKED_INVOICES;

  if (picked.size === 0) return null;

  const handleSend = async () => {
    setBusy('send');
    try {
      const result = await sendInvoices({ invoiceIds: [...picked] }).unwrap();
      const what = picked.size === 1 ? 'Invoice' : `${picked.size} invoices`;
      const where =
        result.emailsSent > 1 ? `${result.emailsSent} clients` : result.sentTo.join(' and ');
      dispatch(toastPushed({ variant: 'success', message: `${what} sent to ${where}.` }));
      if (result.notSentTo.length > 0) {
        dispatch(
          toastPushed({
            variant: 'destructive',
            message: `Couldn't email ${result.notSentTo.join(', ')} — try them again.`,
          }),
        );
      }
      onClear();
    } catch (err) {
      const error = parseApiError(err, 'Could not send the invoices.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    setBusy('download');
    try {
      const blob = await downloadInvoicesPdf([...picked]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoices-${new Date().toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not download the invoices.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      role="region"
      aria-label="Selected invoices"
      className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-primary/5 px-4 py-2 text-sm"
    >
      <span className="font-medium">
        {picked.size} selected
        {tooMany ? (
          <span className="ml-2 font-normal text-destructive">
            — at most {MAX_PICKED_INVOICES} at once
          </span>
        ) : null}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="h-8"
          disabled={busy !== null || tooMany}
          onClick={() => void handleSend()}
        >
          <Send className="h-3.5 w-3.5" />
          {busy === 'send' ? 'Sending…' : 'Send'}
        </Button>
        {allowDownload ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy !== null || tooMany}
            onClick={() => void handleDownload()}
          >
            <FileDown className="h-3.5 w-3.5" />
            {busy === 'download' ? 'Downloading…' : 'Download PDFs'}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8"
          disabled={busy !== null}
          onClick={onClear}
        >
          <X className="h-3.5 w-3.5" />
          Clear
        </Button>
      </div>
    </div>
  );
}
