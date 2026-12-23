import { AlertCircle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';

interface TableErrorProps {
  entity: string;
  onRetry?: () => void;
}

interface TableEmptyProps {
  entity: string;
  filtered?: boolean;
  onRetry?: () => void;
}

export function TableError({ entity, onRetry }: TableErrorProps) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <div className="rounded-full bg-destructive/10 p-3 text-destructive">
        <AlertCircle className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-semibold">Couldn't load {entity}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Something went wrong fetching the {entity} list.
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function TableEmpty({ entity, filtered = false, onRetry }: TableEmptyProps) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <div className="rounded-full bg-muted p-3 text-muted-foreground">
        <Inbox className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-semibold">No {entity} found</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {filtered
            ? `No ${entity} match your current filters.`
            : `No ${entity} have been added yet.`}
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

/**
 * A message (empty / error state) as the only row of a table's body, so the
 * column headers still show above it — every table keeps its header when
 * there's nothing to list. In a table given `h-full` (its area a set height)
 * the row takes the height left, so the message sits in the middle.
 */
export function TableMessageRow({
  children,
  colSpan = 100,
}: {
  children: ReactNode;
  /** The table's column count — needed for a `table-fixed` table, where extra columns take width. */
  colSpan?: number;
}) {
  return (
    <TableRow className="h-full hover:bg-transparent">
      <TableCell colSpan={colSpan} className="p-0 align-middle">
        {children}
      </TableCell>
    </TableRow>
  );
}
