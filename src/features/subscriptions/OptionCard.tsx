import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface OptionCardProps {
  title: string;
  description: string;
  icon?: ReactNode;
  selected: boolean;
  onSelect: () => void;
  rows: { label: string; value: ReactNode }[];
  disabled?: boolean;
}

/**
 * One selectable choice within a lifecycle action (which plan to switch to,
 * which cancellation path to take) — title + description + a small "what
 * happens" result preview, highlighted when selected. Shared between
 * CancelSubscriptionDialog and ChangePlanDialog so the card pattern from the
 * design mockup reads identically everywhere, built from existing Tailwind
 * tokens (no new CSS).
 */
export function OptionCard({
  title,
  description,
  icon,
  selected,
  onSelect,
  rows,
  disabled,
}: OptionCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-disabled={disabled}
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-3 text-left text-xs transition-colors',
        disabled ? 'cursor-not-allowed opacity-50' : 'hover:border-primary',
        selected ? 'border-primary bg-primary/5' : 'border-border',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          {icon}
          {title}
        </div>
        {selected ? <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden /> : null}
      </div>
      {description ? <p className="text-muted-foreground">{description}</p> : null}
      <div className="mt-auto space-y-1 border-t pt-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{row.label}</span>
            <span className="font-semibold">{row.value}</span>
          </div>
        ))}
      </div>
    </button>
  );
}
