import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  /**
   * 'card'   — wraps in a Card (default, standalone use)
   * 'inline' — plain flex column, for use inside a table cell or tight space
   */
  variant?: 'card' | 'inline';
}

export function EmptyState({ icon, title, description, action, variant = 'card' }: EmptyStateProps) {
  const inner = (
    <>
      {icon ? (
        <div className="rounded-full bg-muted p-3 text-muted-foreground" aria-hidden>
          {icon}
        </div>
      ) : null}
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        {description ? (
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </>
  );

  if (variant === 'inline') {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        {inner}
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        {inner}
      </CardContent>
    </Card>
  );
}
