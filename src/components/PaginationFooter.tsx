import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

interface PaginationFooterProps {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
  /** Both omitted → no rows-per-page selector is rendered (Prev/Next + the
   * "Page X of Y" label only). Pass both to let the viewer change how many
   * rows come back per page — matches AuditLogPage's original reference bar. */
  pageSize?: number;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: readonly number[];
  /** Nothing to page (loading, empty, error): shown, every control disabled. */
  disabled?: boolean;
}

/**
 * The one shared pagination bar for every server-paginated list page —
 * originally AuditLogPage.tsx's own inline footer (the first page in this
 * app to get real pagination, page-size selector included); extracted here
 * so every list page, AuditLogPage included, renders and behaves identically
 * instead of re-implementing this bar per page.
 */
export function PaginationFooter({
  page,
  totalPages,
  total,
  onPageChange,
  pageSize,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  disabled = false,
}: PaginationFooterProps) {
  const off = disabled || total === 0;
  const pages = Math.max(1, totalPages);
  return (
    <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-2">
        <span>
          Page {Math.min(page, pages)} of {pages} · {total.toLocaleString('en-US')} total
        </span>
        {pageSize !== undefined && onPageSizeChange ? (
          <Select
            value={String(pageSize)}
            onValueChange={(v) => onPageSizeChange(Number(v))}
            disabled={off}
          >
            <SelectTrigger className="h-7 w-[70px] text-xs" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={off || page <= 1}
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={off || page >= pages}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/**
 * The bar a list shows while it has nothing to page — loading, no results,
 * or an error: same place and look, every control disabled.
 */
export function DisabledPaginationFooter({ pageSize = DEFAULT_PAGE_SIZE }: { pageSize?: number }) {
  return (
    <PaginationFooter
      page={1}
      totalPages={1}
      total={0}
      onPageChange={() => undefined}
      pageSize={pageSize}
      onPageSizeChange={() => undefined}
      disabled
    />
  );
}
