import type { ReactNode } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableHeader,
} from '@/components/ui/table';

export interface DataTableProps {
  /**
   * A single <TableRow> containing all <TableHead> cells.
   * DataTable wraps it in <TableHeader className="sticky top-0 z-10 bg-card">.
   */
  header: ReactNode;
  /**
   * <TableRow> elements for the body.
   * DataTable wraps them in <TableBody>.
   */
  children: ReactNode;
  isLoading?: boolean;
  /** Number of skeleton rows shown while loading. */
  loadingRows?: number;
  isEmpty?: boolean;
  /** Rendered when isEmpty is true. Falls back to a generic EmptyState. */
  emptyState?: ReactNode;
  /**
   * Passed as wrapperClassName on the underlying <Table>.
   * Defaults to "h-full" which fills the parent CardContent.
   * Use "max-h-[...]" for tables that live inside non-fixed-height containers.
   */
  wrapperClassName?: string;
}

export function DataTable({
  header,
  children,
  isLoading = false,
  loadingRows = 5,
  isEmpty = false,
  emptyState,
  wrapperClassName = 'h-full',
}: DataTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {Array.from({ length: loadingRows }).map((_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    );
  }

  if (isEmpty) {
    return (
      emptyState ?? (
        <EmptyState
          title="No results"
          description="No items match your current filters."
        />
      )
    );
  }

  return (
    <Table wrapperClassName={`${wrapperClassName} scrollbar-hide`}>
      <TableHeader className="sticky top-0 z-10 bg-card">{header}</TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}
