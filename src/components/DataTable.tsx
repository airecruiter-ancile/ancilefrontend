import { Children, isValidElement, type ReactNode } from 'react';

import { TableEmpty, TableError } from '@/components/TableStates';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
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
  /**
   * The narrowest the table may get before it scrolls sideways inside its
   * card instead of squeezing columns until their text overlaps. Defaults to
   * MIN_COLUMN_WIDTH_PX per header column.
   */
  minWidthPx?: number;
  /**
   * Pins the last column (Actions) to the right edge while the table
   * scrolls sideways — opaque, with a soft left shadow, so the row's
   * buttons stay visible and clickable.
   */
  stickyActions?: boolean;
}

// The last header/body cell, pinned right. Body cells keep the row's own
// hover / selected tint over an opaque card background; full-width
// (colSpan) rows — loading, empty, error — are left alone.
const STICKY_ACTIONS_CLASS = [
  '[&_th:last-child]:sticky [&_th:last-child]:right-0 [&_th:last-child]:z-20 [&_th:last-child]:bg-card',
  '[&_td:last-child:not([colspan])]:sticky [&_td:last-child:not([colspan])]:right-0 [&_td:last-child:not([colspan])]:z-[1] [&_td:last-child:not([colspan])]:bg-card',
  '[&_th:last-child]:shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)] [&_td:last-child:not([colspan])]:shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)]',
  '[&_tr:hover>td:last-child:not([colspan])]:[background:linear-gradient(hsl(var(--muted)/0.4),hsl(var(--muted)/0.4)),hsl(var(--card))]',
  '[&_tr[data-state=selected]>td:last-child:not([colspan])]:bg-muted',
].join(' ');

/** Below this per-column width, cells start running into each other. */
const MIN_COLUMN_WIDTH_PX = 105;

function countColumns(header: ReactNode): number {
  if (!isValidElement<{ children?: ReactNode }>(header)) return 0;
  return Children.toArray(header.props.children).length;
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
  minWidthPx,
  stickyActions = false,
}: DataTableProps) {
  const minWidth = minWidthPx ?? countColumns(header) * MIN_COLUMN_WIDTH_PX;
  // An empty / error table fills its scroll area, so the message row takes
  // the height left under the header and its message sits in the middle.
  // (A table whose area has no set height just shows it under the header.)
  const fill = !isLoading && (isError || isEmpty);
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
          <TableRow className="h-full hover:bg-transparent">
            <TableCell colSpan={100} className="align-middle">
              {errorState ?? <TableError entity="data" />}
            </TableCell>
          </TableRow>
        </TableBody>
      );
    }

    if (isEmpty) {
      return (
        <TableBody>
          <TableRow className="h-full hover:bg-transparent">
            <TableCell colSpan={100} className="align-middle">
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
      className={cn(className, stickyActions && STICKY_ACTIONS_CLASS, fill && 'h-full')}
      style={minWidth > 0 ? { minWidth } : undefined}
      // The scrollbar stays hidden on touch screens (swipe is obvious there)
      // but shows from md, where a table wider than its card is otherwise
      // a mystery.
      wrapperClassName={`${wrapperClassName} ${hideScrollbar ? 'max-md:scrollbar-hide md:scrollbar-thin' : 'scrollbar-thin'}`}
    >
      <TableHeader className="sticky top-0 z-10 bg-card">{header}</TableHeader>
      {renderBody()}
    </Table>
  );
}
