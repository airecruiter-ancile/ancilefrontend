import { Check, Loader2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface CompanyOption {
  companyId: number;
  companyName: string;
}

interface CompanySearchInputProps {
  id?: string;
  value: CompanyOption | null;
  onChange: (company: CompanyOption | null) => void;
  /** Injected so this component has no opinion on which endpoint/auth backs
   * the search — the external-registration call site hits a public route,
   * `AddClientUserDialog.tsx` filters the already-loaded staff dropdown
   * list client-side. Both shapes are the same either way. */
  useSearch: (query: string) => { data?: CompanyOption[]; isFetching: boolean };
  /** Omit to disable "add new" entirely (not every call site wants it). */
  onCreateNew?: (typedName: string) => void;
  /** 2026-09-15 — plain typed text to show when there's no committed
   * `value` to restore: the "add new company" case has no CompanyOption
   * (no companyId), so `value` alone can't carry it back after navigating
   * away and back to a remounted form. Only consulted on mount. */
  initialQuery?: string;
  placeholder?: string;
  disabled?: boolean;
  'aria-invalid'?: boolean;
}

const DEBOUNCE_MS = 400;

/**
 * A lightweight "search an existing company, or add a new one" combobox —
 * hand-rolled since this codebase has no existing Command/Popover primitive
 * (checked `components/ui/` before building this). Used by both the
 * external self-registration Company step and `AddClientUserDialog.tsx`'s
 * global-entry company picker, each supplying their own `useSearch` hook.
 */
export function CompanySearchInput({
  id,
  value,
  onChange,
  useSearch,
  onCreateNew,
  initialQuery,
  placeholder = 'Search companies…',
  disabled = false,
  'aria-invalid': ariaInvalid,
}: CompanySearchInputProps) {
  // What's actually typed — separate from `value` (the committed pick), so
  // typing over an existing selection doesn't fight the parent's state
  // until something is actually picked or "add new" is clicked. Falls back
  // to `initialQuery` (a previously-typed new-company name with no
  // companyId, so it can't travel via `value`) only on this first render.
  const [query, setQuery] = useState(value?.companyName ?? initialQuery ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // A pick made elsewhere (e.g. form reset) should still update the visible
  // text — but only when the input itself isn't mid-edit (open dropdown),
  // or a fresh reset would stomp on what the admin is currently typing.
  // Compares against the *previous* `value` (not a one-shot "first render"
  // flag) so it correctly no-ops on mount even under React 18 StrictMode's
  // dev-only double-invoke of effects — a consume-once flag survives that
  // double-invoke as "already consumed," which would incorrectly treat the
  // second (still-mount-time) run as a real change and stomp the
  // `initialQuery` seed above back to '' before the admin ever sees it.
  const prevValueRef = useRef(value);
  useEffect(() => {
    if (prevValueRef.current !== value) {
      if (!isOpen) setQuery(value?.companyName ?? '');
      prevValueRef.current = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const { data: results = [], isFetching } = useSearch(debouncedQuery);

  // Click-outside closes the dropdown (and, if nothing was picked in the
  // meantime, snaps the visible text back to the last committed value).
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery(value?.companyName ?? '');
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen, value]);

  const exactMatch = results.some((r) => r.companyName.toLowerCase() === query.trim().toLowerCase());
  const showCreateNew = onCreateNew !== undefined && query.trim().length > 0 && !exactMatch;

  return (
    <div ref={containerRef} className="relative">
      <Input
        id={id}
        value={query}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={ariaInvalid}
        autoComplete="off"
        onFocus={() => {
          setIsOpen(true);
          // A pre-filled box (e.g. Edit dialog's current company) otherwise
          // keeps filtering the dropdown down to just that match — clear it
          // on focus so opening the list always shows every company
          // (`useSearch('')`, same "empty query -> everything" convention
          // this file's own call sites already use), not just whatever was
          // already there. Clicking away without picking anything restores
          // the committed value's text (see the click-outside handler below).
          setQuery('');
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setIsOpen(true);
          // Typing over a committed pick clears it — the admin has to
          // explicitly pick again (or "add new") rather than silently
          // keeping a stale companyId attached to new-looking text.
          if (value) onChange(null);
        }}
      />
      {isOpen && (query.trim().length > 0 || results.length > 0) ? (
        <div className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-input bg-popover shadow-md">
          {isFetching ? (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Searching…
            </div>
          ) : results.length === 0 && !showCreateNew ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">No matching companies.</p>
          ) : (
            <>
              {results.map((company) => (
                <button
                  key={company.companyId}
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                  // onMouseDown, not onClick — fires before the input's own
                  // onBlur/click-outside handler would otherwise close this
                  // dropdown first and swallow the click.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(company);
                    setQuery(company.companyName);
                    setIsOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      value?.companyId === company.companyId ? 'opacity-100' : 'opacity-0',
                    )}
                    aria-hidden
                  />
                  {company.companyName}
                </button>
              ))}
              {showCreateNew ? (
                <button
                  type="button"
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary hover:bg-accent',
                    results.length > 0 && 'border-t border-border',
                  )}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const typed = query.trim();
                    onCreateNew?.(typed);
                    setIsOpen(false);
                  }}
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  Add "{query.trim()}" as a new company
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
