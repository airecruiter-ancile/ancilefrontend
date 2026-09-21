import type { ReactNode } from 'react';

import { TableEmpty, TableError } from '@/components/TableStates';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export interface DataTableProps {
  /** A single <TableRow> of <TableHead> cells — always rendered. */
  header: ReactNode;
  /** <TableRow> elements for the body — rendered only when not loading/empty/error. */
  children: ReactNode;
  /** Passed as className on the underlying <table> element itself (distinct
   * from wrapperClassName's scroll-container div below) — e.g. "table-fixed"
   * for a table whose header widths must be respected exactly rather than
   * reflowed around cell content. */
  className?: string;
  isLoading?: boolean;
  /** Number of skeleton rows shown while loading. */
  loadingRows?: number;
  isEmpty?: boolean;
  /** Rendered inside the table body when isEmpty is true. */
  emptyState?: ReactNode;
  isError?: boolean;
  /** Rendered inside the table body when isError is true. */
  errorState?: ReactNode;
  /**
   * Passed as wrapperClassName on the underlying <Table>.
   * Defaults to "h-full" which fills the parent CardContent.
   * Use "max-h-[...]" for tables that live inside non-fixed-height containers.
   */
  wrapperClassName?: string;
  /**
   * Hides the horizontal/vertical scrollbar (still scrollable, just no visual
   * track). Defaults to true, matching every existing table's look. Set to
   * false for a table wide enough that a visible scrollbar is the only hint
   * a viewer has that there's more to scroll to.
   */
  hideScrollbar?: boolean;
}

export function DataTable({
  header,
  children,
  className,
  isLoading = false,
  loadingRows = 5,
  isEmpty = false,
  emptyState,
  isError = false,
  errorState,
  wrapperClassName = 'h-full',
  hideScrollbar = true,
}: DataTableProps) {
  const renderBody = () => {
    if (isLoading) {
      return (
        <TableBody>
          {Array.from({ length: loadingRows }).map((_, i) => (
            <TableRow key={i} className="hover:bg-transparent">
              <TableCell colSpan={100} className="py-3">
                <Skeleton className="h-5 w-full" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      );
    }

    if (isError) {
      return (
        <TableBody>
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={100}>
              {errorState ?? <TableError entity="data" />}
            </TableCell>
          </TableRow>
        </TableBody>
      );
    }

    if (isEmpty) {
      return (
        <TableBody>
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={100}>
              {emptyState ?? <TableEmpty entity="results" />}
            </TableCell>
          </TableRow>
        </TableBody>
      );
    }

    return <TableBody>{children}</TableBody>;
  };

  return (
    <Table
      className={className}
      wrapperClassName={`${wrapperClassName} ${hideScrollbar ? 'scrollbar-hide' : 'scrollbar-thin'}`}
    >
      <TableHeader className="sticky top-0 z-10 bg-card">{header}</TableHeader>
      {renderBody()}
    </Table>
  );
}
