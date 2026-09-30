import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import type { ReactNode } from 'react';

import { TableCell, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

/**
 * One draggable row for a manually-reorderable admin list (Products,
 * Package Categories, Packages) — bakes in a leading grip-handle cell so
 * every such table gets the same column, rather than each page wiring its
 * own `useSortable` + handle button. Pair with a matching leading
 * `<TableHead className="w-8" />` in the table header, a `<DndContext>` +
 * `<SortableContext items={ids} strategy={verticalListSortingStrategy}>`
 * wrapping the rows, and an `onDragEnd` that reorders and persists.
 */
export function SortableTableRow({
  id,
  children,
  className,
  /** Reordering only makes sense against a complete, unfiltered list (the
   * ids sent to the reorder endpoint become sortOrder 0..n-1 for exactly
   * the visible rows) — pass true while any search/status/category filter
   * narrows the list, so the handle shows but doesn't drag. */
  disabled = false,
}: {
  id: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={cn(isDragging && 'relative z-10 bg-muted/60', className)}
    >
      <TableCell className="w-8 px-2">
        <button
          type="button"
          aria-label={disabled ? 'Clear filters to reorder' : 'Drag to reorder'}
          disabled={disabled}
          {...attributes}
          {...listeners}
          className={cn(
            'flex h-6 w-6 touch-none items-center justify-center text-muted-foreground',
            disabled
              ? 'cursor-not-allowed opacity-40'
              : 'cursor-grab hover:text-foreground active:cursor-grabbing',
          )}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
      </TableCell>
      {children}
    </TableRow>
  );
}
