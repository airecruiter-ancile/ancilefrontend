import { ArrowDownWideNarrow } from 'lucide-react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** The backend's `sort` query values (ancilebackend common/dto/list-sort.ts). */
export type ListSort =
  | 'updated'
  | 'newest'
  | 'oldest'
  | 'name_asc'
  | 'name_desc'
  | 'most_used'
  | 'custom';

const DEFAULT_LABEL: Record<ListSort, string> = {
  updated: 'Last updated',
  newest: 'Newest first',
  oldest: 'Oldest first',
  name_asc: 'Name A–Z',
  name_desc: 'Name Z–A',
  most_used: 'Most used',
  custom: 'Custom order',
};

/** The usual set for a named list; logs use just newest/oldest. */
export const NAMED_LIST_SORTS: ListSort[] = ['updated', 'newest', 'oldest', 'name_asc', 'name_desc'];
export const LOG_SORTS: ListSort[] = ['newest', 'oldest'];

/**
 * "Sort by" dropdown shown at the right end of every list's filter bar.
 * `labels` renames an option for a list (e.g. "Title A–Z" on forms).
 */
export function SortSelect({
  value,
  onChange,
  options,
  labels,
  className,
}: {
  value: ListSort;
  onChange: (value: ListSort) => void;
  options: ListSort[];
  labels?: Partial<Record<ListSort, string>>;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as ListSort)}>
      <SelectTrigger className={cn('w-[180px] gap-2', className)} aria-label="Sort by">
        <ArrowDownWideNarrow className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labels?.[option] ?? DEFAULT_LABEL[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
