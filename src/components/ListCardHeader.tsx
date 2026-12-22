import type { ReactNode } from 'react';

/**
 * A list's table card header: its title with the matching-row count, and on
 * the right the list's actions (Sync, Export…) and its "Sort by".
 */
export function ListCardHeader({
  title,
  count,
  noun,
  plural = `${noun}s`,
  actions,
  sort,
}: {
  title: string;
  /** Rows matching the filters; nothing shown while still loading. */
  count?: number;
  noun: string;
  plural?: string;
  actions?: ReactNode;
  sort?: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {count !== undefined && (
          <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
            {count.toLocaleString('en-US')} {count === 1 ? noun : plural}
          </span>
        )}
      </div>
      {(actions !== undefined || sort !== undefined) && (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {actions}
          {sort}
        </div>
      )}
    </div>
  );
}
