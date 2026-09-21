import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface PaginationFooterProps {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
}

/**
 * Shared Prev/Next footer for every server-paginated list page — extracted
 * from AuditLogPage.tsx's own footer (the first page in this app to get real
 * pagination), so every page added after it stays visually/behaviorally
 * identical instead of re-implementing the same bar per page. AuditLogPage
 * itself keeps its own inline version (it also has a page-size selector this
 * component doesn't need to support), so it isn't switched over to this.
 */
export function PaginationFooter({ page, totalPages, total, onPageChange }: PaginationFooterProps) {
  return (
    <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
      <span>
        Page {page} of {totalPages} · {total.toLocaleString('en-US')} total
      </span>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
