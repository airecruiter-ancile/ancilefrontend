import { CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Input } from '@/components/ui/input';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

import {
  MAX_YEAR,
  MIN_YEAR,
  addDays,
  clampToMonth,
  dateFieldOrder,
  datePlaceholder,
  formatDisplayDate,
  formatStoredDate,
  maskTypedDate,
  monthGrid,
  monthNames,
  parseStoredDate,
  parseTypedDate,
  sameDay,
  todayYmd,
  weekdayNames,
  yearPage,
  yearPageStart,
  type Ymd,
} from './datePicker';

type View = 'days' | 'months' | 'years';

interface DateQuestionInputProps {
  id: string;
  /** The stored answer, `YYYY-MM-DD` (or '' for none). */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  /** Only for tests: the locale whose date order the box uses (default: the browser's). */
  locale?: string;
}

const navButton =
  'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';
const headerButton =
  'inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';
const gridOption =
  'h-10 rounded-md text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring aria-selected:bg-primary aria-selected:text-primary-foreground disabled:pointer-events-none disabled:opacity-40';

/**
 * The form Date question: a text box in the browser's date order plus our own
 * calendar, replacing `<input type="date">` — whose Chrome / Edge year wheel
 * doesn't return to the days. Picking a month or a year goes straight back to
 * that month's days. The answer is stored as `YYYY-MM-DD`, as before.
 */
export function DateQuestionInput({
  id,
  value,
  onChange,
  onBlur,
  disabled,
  readOnly,
  required,
  locale,
  ...aria
}: DateQuestionInputProps) {
  const order = useMemo(() => dateFieldOrder(locale), [locale]);
  const monthsShort = useMemo(() => monthNames(locale, 'short'), [locale]);
  const monthsLong = useMemo(() => monthNames(locale, 'long'), [locale]);
  const weekdaysNarrow = useMemo(() => weekdayNames(locale, 'narrow'), [locale]);
  const weekdaysLong = useMemo(() => weekdayNames(locale, 'long'), [locale]);

  const selected = parseStoredDate(value);
  const [text, setText] = useState(() => (selected ? formatDisplayDate(selected, order) : value));
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('days');
  const [focusDay, setFocusDay] = useState<Ymd>(() => selected ?? todayYmd());
  const [yearStart, setYearStart] = useState(() => yearPageStart(focusDay.year));
  /** Move the focus into the popup after the next render (the grid or the selected option). */
  const [focusRequest, setFocusRequest] = useState(0);

  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  // An answer set from outside (a prefill link, a reset) shows in the box;
  // the box's own typing is left alone (an unfinished date is reported as
  // its own text, so that value must not overwrite what is being typed).
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => {
    if (value === textRef.current) return;
    const typed = parseTypedDate(textRef.current, order);
    if (value === (typed ? formatStoredDate(typed) : '')) return;
    if (value === '') {
      setText('');
      return;
    }
    const parsed = parseStoredDate(value);
    setText(parsed ? formatDisplayDate(parsed, order) : value);
  }, [value, order]);

  /** Focus the day in focus (days view) or the selected month / year option. */
  const focusInside = (popup: HTMLElement | null) => {
    const target =
      view === 'days'
        ? popup?.querySelector<HTMLElement>(`[data-date="${formatStoredDate(focusDay)}"]`)
        : popup?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
          popup?.querySelector<HTMLElement>('[role="option"]:not(:disabled)');
    target?.focus();
  };

  // After a view change or an arrow key (the popup is already on the page;
  // on open, onOpenAutoFocus below does it once the portal has mounted).
  const focusInsideRef = useRef(focusInside);
  focusInsideRef.current = focusInside;
  useEffect(() => {
    if (open && focusRequest > 0) focusInsideRef.current(popupRef.current);
  }, [open, view, focusDay, focusRequest]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    setView('days');
    if (restoreFocus) inputRef.current?.focus();
  };

  // Escape is listened for on the whole document (Radix), so it still works
  // after a month / year pick removed the focused option.
  const onEscape = () => {
    if (view !== 'days') {
      setView('days');
      setFocusRequest((n) => n + 1);
    } else {
      close(true);
    }
  };

  const openCalendar = () => {
    const start = selected ?? todayYmd();
    setFocusDay(start);
    setYearStart(yearPageStart(start.year));
    setView('days');
    setOpen(true);
    setFocusRequest((n) => n + 1);
  };

  const choose = (date: Ymd | null) => {
    setText(date ? formatDisplayDate(date, order) : '');
    onChange(date ? formatStoredDate(date) : '');
    close(true);
  };

  const showMonth = (year: number, month: number, moveFocus: boolean) => {
    const inMonth = selected && selected.year === year && selected.month === month;
    setFocusDay(inMonth ? selected : clampToMonth(year, month, focusDay.day));
    setView('days');
    if (moveFocus) setFocusRequest((n) => n + 1);
  };

  // Only a real date can be typed (maskTypedDate). A complete one is
  // reported as YYYY-MM-DD; an unfinished one as the text itself, so the
  // answer check says "Enter a valid date (…)" rather than "required".
  const onType = (next: string) => {
    const masked = maskTypedDate(next, order);
    setText(masked);
    const typed = parseTypedDate(masked, order);
    onChange(typed ? formatStoredDate(typed) : masked);
  };

  const onBoxBlur = () => {
    const typed = parseTypedDate(text, order);
    if (typed) setText(formatDisplayDate(typed, order));
    onBlur?.();
  };

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setFocusDay(addDays(focusDay, step));
    setFocusRequest((n) => n + 1);
  };

  const today = todayYmd();
  const viewYear = focusDay.year;
  const viewMonth = focusDay.month;
  const gridLabel = `${monthsLong[viewMonth]} ${viewYear}`;
  const weeks = useMemo(() => {
    const days = monthGrid(viewYear, viewMonth);
    return Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7));
  }, [viewYear, viewMonth]);
  const locked = disabled || readOnly;

  return (
    <Popover open={open} onOpenChange={(next) => (next ? openCalendar() : close(false))}>
      <PopoverAnchor asChild>
    <div ref={wrapRef} className="relative">
      <Input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={datePlaceholder(order)}
        maxLength={10}
        value={text}
        disabled={disabled}
        readOnly={readOnly}
        aria-required={required || undefined}
        aria-describedby={aria['aria-describedby']}
        aria-invalid={aria['aria-invalid'] || undefined}
        className="pr-10"
        onChange={(e) => onType(e.target.value)}
        onBlur={onBoxBlur}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && e.altKey && !locked) {
            e.preventDefault();
            openCalendar();
          }
        }}
      />
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Choose date"
          aria-haspopup="dialog"
          disabled={locked}
          className={cn(navButton, 'absolute right-0.5 top-1/2 -translate-y-1/2')}
        >
          <CalendarIcon className="h-4 w-4" aria-hidden />
        </button>
      </PopoverTrigger>
    </div>
      </PopoverAnchor>

          {/* Portalled to <body> with fixed positioning (Radix / floating-ui):
              below the box, or above it when there's more room; kept 8 px
              inside the window; height capped to the room left; follows
              scroll and resize; works inside a dialog (the builder Preview). */}
          <PopoverContent
            ref={popupRef}
            aria-label="Choose a date"
            side="bottom"
            align="start"
            sideOffset={4}
            collisionPadding={8}
            style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}
            className="w-[min(288px,calc(100vw-16px))] overflow-y-auto p-3"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              focusInside(event.currentTarget as HTMLElement);
            }}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              onEscape();
            }}
            onInteractOutside={(event) => {
              // The box (and its calendar button) is not "outside".
              if (wrapRef.current?.contains(event.target as Node)) event.preventDefault();
            }}
          >
            {view === 'years' ? (
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  className={navButton}
                  aria-label="Previous 12 years"
                  disabled={yearStart <= MIN_YEAR}
                  onClick={() => setYearStart((s) => s - 12)}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <span className="text-sm font-medium">
                  {Math.max(yearStart, MIN_YEAR)} – {Math.min(yearStart + 11, MAX_YEAR)}
                </span>
                <button
                  type="button"
                  className={navButton}
                  aria-label="Next 12 years"
                  disabled={yearStart + 12 > MAX_YEAR}
                  onClick={() => setYearStart((s) => s + 12)}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  className={navButton}
                  aria-label="Previous month"
                  onClick={() => {
                    const date = addDays({ year: viewYear, month: viewMonth, day: 1 }, -1);
                    showMonth(date.year, date.month, false);
                  }}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <div className="flex items-center">
                  <button
                    type="button"
                    className={headerButton}
                    aria-haspopup="listbox"
                    aria-expanded={view === 'months'}
                    onClick={() => {
                      setView(view === 'months' ? 'days' : 'months');
                      setFocusRequest((n) => n + 1);
                    }}
                  >
                    {monthsLong[viewMonth]}
                    <span aria-hidden>▾</span>
                  </button>
                  <button
                    type="button"
                    className={headerButton}
                    aria-haspopup="listbox"
                    aria-expanded={false}
                    onClick={() => {
                      setYearStart(yearPageStart(viewYear));
                      setView('years');
                      setFocusRequest((n) => n + 1);
                    }}
                  >
                    {viewYear}
                    <span aria-hidden>▾</span>
                  </button>
                </div>
                <button
                  type="button"
                  className={navButton}
                  aria-label="Next month"
                  onClick={() => {
                    const date = addDays({ year: viewYear, month: viewMonth, day: 28 }, 7);
                    showMonth(date.year, date.month, false);
                  }}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            )}

            {view === 'months' && (
              <div role="listbox" aria-label="Months" className="grid grid-cols-3 gap-1">
                {monthsShort.map((name, month) => (
                  <button
                    key={name}
                    type="button"
                    role="option"
                    aria-selected={month === viewMonth}
                    className={gridOption}
                    onClick={() => showMonth(viewYear, month, true)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}

            {view === 'years' && (
              <div role="listbox" aria-label="Years" className="grid grid-cols-3 gap-1">
                {yearPage(yearStart).map((year) => (
                  <button
                    key={year}
                    type="button"
                    role="option"
                    aria-selected={year === viewYear}
                    disabled={year < MIN_YEAR || year > MAX_YEAR}
                    className={gridOption}
                    onClick={() => showMonth(year, viewMonth, true)}
                  >
                    {year}
                  </button>
                ))}
              </div>
            )}

            {view === 'days' && (
              <div role="grid" aria-label={gridLabel} onKeyDown={onGridKeyDown}>
                <div role="row" className="grid grid-cols-7">
                  {weekdaysNarrow.map((initial, index) => (
                    <span
                      key={weekdaysLong[index]}
                      role="columnheader"
                      aria-label={weekdaysLong[index]}
                      className="flex h-8 items-center justify-center text-xs font-normal text-muted-foreground"
                    >
                      {initial}
                    </span>
                  ))}
                </div>
                {weeks.map((week) => (
                  <div key={formatStoredDate(week[0] as Ymd)} role="row" className="grid grid-cols-7">
                    {week.map((date) => {
                      const isSelected = sameDay(date, selected);
                      const isToday = sameDay(date, today);
                      const outside = date.month !== viewMonth;
                      return (
                        <div
                          key={formatStoredDate(date)}
                          role="gridcell"
                          aria-selected={isSelected}
                          className="flex items-center justify-center p-px"
                        >
                          <button
                            type="button"
                            data-date={formatStoredDate(date)}
                            tabIndex={sameDay(date, focusDay) ? 0 : -1}
                            aria-label={formatDisplayDate(date, order)}
                            aria-current={isToday ? 'date' : undefined}
                            className={cn(
                              'h-9 w-full rounded-md text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                              outside && 'text-muted-foreground opacity-60',
                              isToday && !isSelected && 'border border-primary',
                              isSelected &&
                                'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                            )}
                            onClick={() => choose(date)}
                          >
                            {date.day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2 flex items-center justify-between border-t pt-2">
              <button type="button" className={headerButton} onClick={() => choose(null)}>
                Clear
              </button>
              <button type="button" className={headerButton} onClick={() => choose(todayYmd())}>
                Today
              </button>
            </div>
          </PopoverContent>
    </Popover>
  );
}
