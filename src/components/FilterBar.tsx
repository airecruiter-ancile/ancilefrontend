import { Search } from 'lucide-react';
import type { ReactNode } from 'react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface SearchConfig {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Tailwind width class, e.g. "w-[220px]". Default: "w-[220px]". */
  width?: string;
}

export interface FilterBarProps {
  /** Renders a Search-icon-prefixed input on the left. */
  search?: SearchConfig;
  /** Arbitrary filter controls (Select dropdowns, date inputs, etc.) rendered after search. */
  filters?: ReactNode;
  /**
   * Count label displayed at the far right before actions.
   * e.g. "7 users", "5 plans".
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
 * Renders: [search] [filters...] [count (ml-auto)] [actions] [sort]
 */
export function FilterBar({
  search,
  filters,
  count,
  actions,
  sort,
  className,
}: FilterBarProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      {search && (
        <div className="relative max-w-full">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            placeholder={search.placeholder ?? 'Search…'}
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            className={cn('h-9 max-w-full pl-8', search.width ?? 'w-[220px]')}
            aria-label={search.placeholder ?? 'Search'}
          />
        </div>
      )}

      {filters}

      {/* Count, actions and sort stay together on the right — on the same
          line as the filters when they fit, else on a line of their own,
          still right-aligned. */}
      {(count !== undefined || actions !== undefined || sort !== undefined) && (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
          {count !== undefined && (
            <span className="self-center whitespace-nowrap text-xs text-muted-foreground">
              {count}
            </span>
          )}
          {actions}
          {sort}
        </div>
      )}
    </div>
  );
}
