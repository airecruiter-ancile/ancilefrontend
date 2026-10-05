import { CalendarIcon } from 'lucide-react';
import { format, parseISO } from 'date-fns';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getDateFormatPattern } from '@/lib/format';
import { cn } from '@/lib/utils';

interface DatePickerProps {
  id?: string;
  /** ISO `YYYY-MM-DD`, matching a native `<input type="date">`'s own value
   * contract — same shape every caller of this component already works
   * with (min/value props elsewhere in the app are all ISO date strings). */
  value?: string;
  /** Inclusive lower bound, same ISO shape as `value`. */
  min?: string;
  onChange: (value: string) => void;
  'aria-invalid'?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * A formatted-text date field + calendar popover, replacing a native
 * `<input type="date">` wherever the displayed text must follow the app's
 * configured date-format setting (Settings → dateFormat) — a native date
 * input always renders in the browser/OS locale and ignores app-level
 * formatting entirely, which is exactly the gap this exists to close.
 * Keeps the same ISO `YYYY-MM-DD` value/onChange contract a native date
 * input has, so it drops in without changing the surrounding form's own
 * state shape or validation.
 */
export function DatePicker({
  id,
  value,
  min,
  onChange,
  disabled,
  placeholder = 'Select date',
  ...props
}: DatePickerProps) {
  const selected = value ? parseISO(value) : undefined;
  const minDate = min ? parseISO(min) : undefined;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={props['aria-invalid']}
          className={cn(
            'h-9 w-full justify-start px-3 text-left text-sm font-normal',
            !selected && 'text-muted-foreground',
            props['aria-invalid'] && 'border-destructive',
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4 shrink-0 opacity-50" />
          {selected ? format(selected, getDateFormatPattern()) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? minDate}
          disabled={minDate ? { before: minDate } : undefined}
          onSelect={(date) => {
            if (date) onChange(format(date, 'yyyy-MM-dd'));
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
