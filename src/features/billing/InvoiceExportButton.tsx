import { Download } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { downloadInvoicesExport, type InvoiceFilters } from '@/features/billing/api';
import { toastPushed } from '@/features/ui/toastSlice';

/**
 * Export (an icon button with a tooltip): the invoices matching `filters`
 * — every page — as an Excel or PDF file. Billing's Invoice history and a
 * client's Billing tab.
 */
export function InvoiceExportButton({
  filters,
  disabled = false,
}: {
  filters: InvoiceFilters;
  /** Nothing to export (e.g. a client's Billing tab showing payment links only). */
  disabled?: boolean;
}) {
  const dispatch = useAppDispatch();
  const [exporting, setExporting] = useState(false);

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    setExporting(true);
    try {
      const blob = await downloadInvoicesExport(filters, format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoices-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not export the invoices.';
      dispatch(toastPushed({ variant: 'destructive', message }));
    } finally {
      setExporting(false);
    }
  };

  const label = exporting ? 'Exporting…' : 'Export invoices';
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label={label}
              disabled={exporting || disabled}
            >
              <Download className="h-4 w-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => void handleExport('xlsx')}>Excel (.xlsx)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => void handleExport('pdf')}>PDF</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
