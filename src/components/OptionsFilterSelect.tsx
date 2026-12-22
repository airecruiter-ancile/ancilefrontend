import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ACTIVE_FILTER_CLASS } from '@/lib/appliedFilters';
import { cn } from '@/lib/utils';

/** One choice of a list filter, as a `filter-options` endpoint returns it. */
export interface FilterOption<V extends string = string> {
  value: V;
  label: string;
}

/**
 * A list filter whose choices come from the backend — "All …" plus each
 * option. `value` is 'all' or one option's value (what the list query sends).
 */
export function OptionsFilterSelect<V extends string>({
  value,
  onChange,
  options,
  allLabel,
  ariaLabel,
  className = 'w-[170px]',
  disabled,
}: {
  value: V | 'all';
  onChange: (value: V | 'all') => void;
  options: readonly FilterOption<V>[] | undefined;
  allLabel: string;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as V | 'all')} disabled={disabled}>
      <SelectTrigger className={cn(className, value !== 'all' && ACTIVE_FILTER_CLASS)} aria-label={ariaLabel}>
        <SelectValue placeholder={allLabel} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{allLabel}</SelectItem>
        {(options ?? []).map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
