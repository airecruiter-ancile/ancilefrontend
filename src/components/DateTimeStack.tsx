import { formatDate, formatTime, isTimeShown } from '@/lib/format';

/**
 * A timestamp in a table cell: the date, and under it the time in the
 * admin's time format (Settings → Date/Time format) — the same two-line
 * look as the log pages. With the time format Off, just the date.
 */
export function DateTimeStack({ value }: { value: string | Date }) {
  return (
    <div className="leading-tight">
      <div>{formatDate(value)}</div>
      {isTimeShown() && (
        <div className="mt-0.5 text-[11px] text-muted-foreground">{formatTime(value)}</div>
      )}
    </div>
  );
}
