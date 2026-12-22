import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value?: ReactNode;
  changeLabel?: string;
  changeDirection?: 'up' | 'down' | 'flat' | 'warning';
  icon?: ReactNode;
  /** Data still loading: the label and icon render straight away, the value
   * (and the trend line, when the card has one) show placeholders. */
  loading?: boolean;
}

const changeStyles: Record<NonNullable<StatCardProps['changeDirection']>, string> = {
  up: 'text-emerald-600',
  down: 'text-red-600',
  warning: 'text-amber-600',
  flat: 'text-muted-foreground',
};

export function StatCard({
  label,
  value,
  changeLabel,
  changeDirection,
  icon,
  loading = false,
}: StatCardProps) {
  const direction = changeDirection ?? 'flat';
  const Icon =
    direction === 'up'
      ? ArrowUpRight
      : direction === 'down'
        ? ArrowDownRight
        : Minus;

  return (
    <Card>
      <CardContent className="flex items-start justify-between p-5">
        <div className="min-w-0 flex-1">
          <div className="kpi-label">{label}</div>
          {loading ? (
            <Skeleton className="mt-2 h-8 w-20" />
          ) : (
            <div className="mt-2 kpi-value truncate" title={typeof value === 'string' ? value : undefined}>
              {value}
            </div>
          )}
          {loading ? (
            changeDirection ? <Skeleton className="mt-2 h-4 w-32 max-w-full" /> : null
          ) : changeLabel ? (
            <div
              className={cn(
                'mt-2 flex items-center gap-1 kpi-trend font-medium',
                changeStyles[direction],
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden />
              <span>{changeLabel}</span>
            </div>
          ) : null}
        </div>
        {icon ? (
          <div className="ml-4 rounded-lg bg-primary/10 p-2 text-primary" aria-hidden>
            {icon}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
