import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

import { COUNTRY_CODES, searchCountryCodes } from './phoneField';

const NONE_LABEL = 'None (respondents type it if needed)';

interface Option {
  code: string | null;
  label: string;
}

/**
 * The Phone question's Country code setting: a button showing the chosen code
 * that opens a searchable list (digits match codes that start with them,
 * anything else matches country names). Saves the code string, or null for
 * None — the same as the plain select it replaces.
 */
export function CountryCodePicker({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string | null;
  onChange: (code: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  /** false when Tab closed the list: the focus moves on instead of back to the button. */
  const returnFocus = useRef(true);
  const listId = useId();

  const options: Option[] = useMemo(
    () => [
      ...(query.trim() === '' ? [{ code: null, label: NONE_LABEL }] : []),
      ...searchCountryCodes(query),
    ],
    [query],
  );
  const optionId = (index: number) => `${listId}-option-${index}`;
  const chosen = COUNTRY_CODES.find((c) => c.code === value);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  const onOpenChange = (next: boolean) => {
    if (next) {
      setQuery('');
      // With an empty query the list is None, then COUNTRY_CODES in order.
      setActive(value === null ? 0 : COUNTRY_CODES.findIndex((c) => c.code === value) + 1);
      returnFocus.current = true;
    }
    setOpen(next);
  };

  const pick = (option: Option) => {
    onChange(option.code);
    setOpen(false);
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => Math.min(options.length - 1, Math.max(0, index + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[active];
      if (option) pick(option);
    } else if (event.key === 'Tab') {
      returnFocus.current = false;
      setOpen(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-haspopup="listbox"
          className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-left text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !open) {
              event.preventDefault();
              onOpenChange(true);
            }
          }}
        >
          <span className="truncate" title={chosen ? `${chosen.code} ${chosen.label}` : undefined}>
            {chosen ? `${chosen.code} ${chosen.label}` : NONE_LABEL}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
        </button>
      </PopoverTrigger>
      {/* Portalled with fixed positioning: below the button, or above it when
          there's more room; follows scroll; height capped to the room left. */}
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}
        className="flex w-[var(--radix-popover-trigger-width)] min-w-[16rem] flex-col p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          searchRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!returnFocus.current) event.preventDefault();
        }}
      >
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
          <input
            ref={searchRef}
            role="combobox"
            aria-label="Search country or code"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={options.length > 0 ? optionId(active) : undefined}
            placeholder="Search country or code"
            className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onSearchKeyDown}
          />
        </div>
        {options.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            No country or code matches “{query.trim()}”.
          </p>
        ) : (
          <ul id={listId} role="listbox" aria-label="Country codes" className="max-h-72 min-h-0 overflow-y-auto p-1">
            {options.map((option, index) => (
              <li
                key={option.code ?? 'none'}
                id={optionId(index)}
                role="option"
                aria-selected={option.code === value}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm',
                  index === active && 'bg-accent text-accent-foreground',
                )}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(option)}
              >
                <span className="w-4 shrink-0" aria-hidden>
                  {option.code === value ? '✓' : ''}
                </span>
                {option.code !== null && <span className="w-12 shrink-0 tabular-nums">{option.code}</span>}
                <span>{option.label}</span>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
