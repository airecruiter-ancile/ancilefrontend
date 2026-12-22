import { RotateCcw, Search, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AppliedFilter } from '@/lib/appliedFilters';
import { cn } from '@/lib/utils';

export interface SearchConfig {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Smallest width, as a Tailwind class, e.g. "w-[220px]" (default) — the box grows to fit its placeholder. */
  width?: string;
}

export interface FilterBarProps {
  /** Renders a Search-icon-prefixed input on the left. */
  search?: SearchConfig;
  /** Arbitrary filter controls (Select dropdowns, date inputs, etc.) rendered after search. */
  filters?: ReactNode;
  /** The filters in use — listed as removable chips on an "Applied:" row below. */
  applied?: AppliedFilter[];
  /** Clears every filter — the reset button at the row's end (disabled when none is applied). */
  onReset?: () => void;
  /**
   * Count label displayed at the far right before actions.
   * e.g. "7 users", "5 plans". (Lists with a ListCardHeader show it there instead.)
   */
  count?: string;
  /** Buttons or other actions rendered at the far right. */
  actions?: ReactNode;
  /** The list's "Sort by" control (SortSelect) — always the right-most item. */
  sort?: ReactNode;
  className?: string;
}

/**
 * Unified filter bar used inside a Card > CardContent wrapper.
 * Renders: [search] [filters...] [count] [actions] [sort] [reset]
 * and, while any filter is in use, an "Applied:" row of removable chips.
 */
export function FilterBar({
  search,
  filters,
  applied = [],
  onReset,
  count,
  actions,
  sort,
  className,
}: FilterBarProps) {
  const searching = search !== undefined && search.value.trim() !== '';
  const placeholder = search?.placeholder ?? 'Search';
  // Wide enough for the whole placeholder (icon, padding and the clear button
  // included) — a set width never cuts its last word off; max-w-full still wins.
  const setWidth = /w-\[(\d+)px\]/.exec(search?.width ?? 'w-[220px]')?.[1] ?? '220';
  const searchWidth = `max(${setWidth}px, calc(${placeholder.length}ch + 3.5rem))`;
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-3">
        {search && (
          <div className="relative max-w-full">
            <Search
              className={cn(
                'pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2',
                searching ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden
            />
            <Input
              type="search"
              placeholder={placeholder}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              className={cn('h-9 max-w-full pl-8', searching && 'border-primary')}
              style={{ width: searchWidth }}
              aria-label={placeholder}
            />
          </div>
        )}

        {filters}

        {/* Count, actions and sort stay together on the right — on the same
            line as the filters when they fit, else on a line of their own,
            still right-aligned. */}
        {(count !== undefined || actions !== undefined || sort !== undefined || onReset) && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            {count !== undefined && (
              <span className="self-center whitespace-nowrap text-xs text-muted-foreground">
                {count}
              </span>
            )}
            {actions}
            {sort}
            {onReset && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0 text-primary"
                onClick={onReset}
                disabled={applied.length === 0}
                title="Reset filters"
                aria-label="Reset filters"
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {applied.length > 0 && (
        <div className="-mx-4 mt-4 flex flex-wrap items-center gap-2 border-t px-4 pt-3">
          <span className="text-xs text-muted-foreground">Applied:</span>
          {applied.map((filter) => (
            <span
              key={filter.key}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-primary/10 py-1 pl-2.5 pr-1.5 text-xs font-medium text-primary"
            >
              <span className="truncate" title={`${filter.label}: ${filter.value}`}>
                {filter.label}: {filter.value}
              </span>
              <button
                type="button"
                className="rounded p-0.5 hover:bg-primary/15"
                onClick={filter.onClear}
                aria-label={`Remove ${filter.label} filter`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
