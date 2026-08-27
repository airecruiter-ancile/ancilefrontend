import type { ReactNode } from 'react';

import { EmptyState } from '@/components/EmptyState';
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
}

export function DataTable({
  header,
  children,
  isLoading = false,
  loadingRows = 5,
  isEmpty = false,
  emptyState,
  isError = false,
  errorState,
  wrapperClassName = 'h-full',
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
              {errorState ?? (
                <EmptyState
                  variant="inline"
                  title="Couldn't load data"
                  description="Something went wrong fetching the list."
                />
              )}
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
              {emptyState ?? (
                <EmptyState
                  variant="inline"
                  title="No results"
                  description="No items match your current filters."
                />
              )}
            </TableCell>
          </TableRow>
        </TableBody>
      );
    }

    return <TableBody>{children}</TableBody>;
  };

  return (
    <Table wrapperClassName={`${wrapperClassName} scrollbar-hide`}>
      <TableHeader className="sticky top-0 z-10 bg-card">{header}</TableHeader>
      {renderBody()}
    </Table>
  );
}
