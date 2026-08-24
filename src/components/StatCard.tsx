import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: ReactNode;
  changeLabel?: string;
  changeDirection?: 'up' | 'down' | 'flat' | 'warning';
  icon?: ReactNode;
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
  changeDirection = 'flat',
  icon,
}: StatCardProps) {
  const Icon =
    changeDirection === 'up'
      ? ArrowUpRight
      : changeDirection === 'down'
        ? ArrowDownRight
        : Minus;

  return (
    <Card>
      <CardContent className="flex items-start justify-between p-5">
        <div className="min-w-0">
          <div className="kpi-label">{label}</div>
          <div className="mt-2 kpi-value truncate">{value}</div>
          {changeLabel ? (
            <div
              className={cn(
                'mt-2 flex items-center gap-1 kpi-trend font-medium',
                changeStyles[changeDirection],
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
