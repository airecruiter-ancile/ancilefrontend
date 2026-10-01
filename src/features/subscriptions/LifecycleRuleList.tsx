import type { ReactNode } from 'react';

interface LifecycleRuleListProps {
  rows: { label: string; value: ReactNode }[];
  className?: string;
}

/**
 * "What will happen" summary — a label/value row per line, bottom-border
 * divider between rows. Shared across the subscription lifecycle dialogs
 * (Pause/Cancel/Change Plan) so the business-rule explanation reads
 * identically everywhere instead of three different ad hoc layouts.
 */
export function LifecycleRuleList({ rows, className }: LifecycleRuleListProps) {
  return (
    <div className={`rounded-md border bg-muted/40 px-3 py-1 ${className ?? ''}`}>
      {rows.map((row, i) => (
        <div
          key={row.label}
          className={`flex items-center justify-between gap-3 py-2 text-xs ${
            i < rows.length - 1 ? 'border-b' : ''
          }`}
        >
          <span className="text-muted-foreground">{row.label}</span>
          <span className="font-semibold text-right">{row.value}</span>
        </div>
      ))}
    </div>
  );
}
