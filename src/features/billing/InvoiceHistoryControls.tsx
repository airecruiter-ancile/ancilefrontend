import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

import { PAGE_SIZE_OPTIONS } from '@/components/PaginationFooter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { InvoiceStatus } from '@/types/domain';

import { shortDay } from './billingDisplay';

/** Invoice history's status views: a status, or each client's newest paid / failed one. */
export type InvoiceStatusFilter = InvoiceStatus | 'all' | 'last_paid' | 'last_failed';

const MAIN_TABS: { value: 'all' | 'paid' | 'failed'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'failed', label: 'Failed' },
];

const MORE_VIEWS: { value: InvoiceStatusFilter; label: string }[] = [
  { value: 'refunded', label: 'Refunded' },
  { value: 'pending_ach', label: 'ACH processing' },
  { value: 'last_paid', label: 'Last paid (per client)' },
  { value: 'last_failed', label: 'Last failed (per client)' },
];

/** All / Paid / Failed with their counts, and the less-used views under "More". */
export function InvoiceStatusTabs({
  value,
  counts,
  onChange,
}: {
  value: InvoiceStatusFilter;
  counts: Partial<Record<'all' | 'paid' | 'failed', number>>;
  onChange: (value: InvoiceStatusFilter) => void;
}) {
  const moreSelected = MORE_VIEWS.some((v) => v.value === value);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label="Invoice status" className="inline-flex rounded-lg bg-muted p-1">
        {MAIN_TABS.map((tab) => {
          const selected = tab.value === value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(tab.value)}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                selected ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {counts[tab.value] !== undefined ? (
                <span
                  className={cn(
                    'rounded px-1.5 text-xs tabular-nums',
                    selected ? 'bg-primary/10 text-primary' : 'bg-background/70',
                  )}
                >
                  {counts[tab.value]}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <Select
        value={moreSelected ? value : ''}
        onValueChange={(v) => onChange(v as InvoiceStatusFilter)}
      >
        <SelectTrigger
          aria-label="More invoice views"
          className={cn('h-9 w-auto min-w-[150px]', moreSelected && 'border-primary/40 text-primary')}
        >
          <SelectValue placeholder="More views" />
        </SelectTrigger>
        <SelectContent>
          {MORE_VIEWS.map((v) => (
            <SelectItem key={v.value} value={v.value}>
              {v.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** "Dates" — the invoice date range, From / To in a popover. */
export function InvoiceDateRangeButton({
  dateFrom,
  dateTo,
  onChange,
}: {
  dateFrom: string;
  dateTo: string;
  onChange: (range: { dateFrom: string; dateTo: string }) => void;
}) {
  const active = dateFrom !== '' || dateTo !== '';
  const label = active
    ? `${dateFrom ? shortDay(`${dateFrom}T00:00:00`) : '…'} – ${dateTo ? shortDay(`${dateTo}T00:00:00`) : '…'}`
    : 'Dates';
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn('h-9 gap-2', active && 'border-primary/40 text-primary')}>
          <CalendarDays className="h-4 w-4" aria-hidden />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="invoice-date-from">From</Label>
          <Input
            id="invoice-date-from"
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => onChange({ dateFrom: e.target.value, dateTo })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="invoice-date-to">To</Label>
          <Input
            id="invoice-date-to"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => onChange({ dateFrom, dateTo: e.target.value })}
          />
        </div>
        {active ? (
          <Button
            variant="ghost"
            size="sm"
            className="w-full gap-1"
            onClick={() => onChange({ dateFrom: '', dateTo: '' })}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
            Clear dates
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

/** "Showing 11–20 of 45 invoices", page size, previous / next. */
export function InvoicePager({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
      <p className="text-sm text-muted-foreground">
        Showing{' '}
        <span className="font-medium text-foreground">
          {first}–{last}
        </span>{' '}
        of <span className="font-medium text-foreground">{total}</span> invoices
      </p>
      <div className="flex items-center gap-2">
        <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
          <SelectTrigger className="h-9 w-[110px]" aria-label="Invoices per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size} / page
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-9 w-9"
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
