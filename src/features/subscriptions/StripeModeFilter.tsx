import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ACTIVE_FILTER_CLASS } from '@/lib/appliedFilters';
import { cn } from '@/lib/utils';
import type { StripeMode, StripeModeFilter } from '@/types/domain';

import { stripeModeOptionLabel } from './stripeModeLabel';

/**
 * The Subscriptions list's Stripe mode filter. Live and test / sandbox
 * Stripe subscriptions never show mixed: the list follows the mode of the
 * Stripe key in use (`active`) until another is picked. Subscriptions not on
 * Stripe show in every mode.
 */
export function StripeModeFilterSelect({
  value,
  active,
  onChange,
}: {
  value: StripeModeFilter;
  active: StripeMode;
  onChange: (value: StripeModeFilter) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as StripeModeFilter)}>
      <SelectTrigger className={cn('w-[190px]', value !== active && ACTIVE_FILTER_CLASS)} aria-label="Stripe mode">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(['live', 'test', 'all'] as const).map((mode) => (
          <SelectItem key={mode} value={mode}>
            {stripeModeOptionLabel(mode, active)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Marks a row from Stripe's test mode / sandbox; nothing for live or not-on-Stripe rows. */
export function StripeModeBadge({ mode }: { mode: StripeMode | null | undefined }) {
  if (mode !== 'test') {
    return null;
  }
  return (
    <Badge variant="warning" className="ml-1 px-1.5 py-0 text-[10px] font-semibold">
      Test
    </Badge>
  );
}
