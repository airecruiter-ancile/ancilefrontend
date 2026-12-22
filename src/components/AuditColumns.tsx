import type { ReactElement } from 'react';

import { DateTimeStack } from '@/components/DateTimeStack';
import { TableCell, TableHead } from '@/components/ui/table';
import { wasUpdated, type AuditStamp } from '@/lib/auditStamp';

/*
 * Every admin listing ends with the same audit columns, in this order,
 * right before Actions: Created On | Updated On | Created By. Returned as
 * arrays (not a component) so DataTable counts each as its own column.
 */

/** Leaves Created By out on a list where it doesn't apply (Internal Staff). */
interface AuditColumnOptions {
  createdBy?: boolean;
}

/** The audit header cells; `width` is each one's Tailwind width class. */
export function auditHeads(
  width = 'w-[10%]',
  { createdBy = true }: AuditColumnOptions = {},
): ReactElement[] {
  const heads = [
    <TableHead key="created-on" className={width}>
      Created On
    </TableHead>,
    <TableHead key="updated-on" className={width}>
      Updated On
    </TableHead>,
    <TableHead key="created-by" className={width}>
      Created By
    </TableHead>,
  ];
  return createdBy ? heads : heads.slice(0, 2);
}

/** A value older rows never recorded (or an unknown creator). */
function NotRecorded() {
  return <span className="text-muted-foreground/70">—</span>;
}

/** The row's audit cells — "—" for anything a legacy row lacks; Updated On
 * stays blank until the row is changed after it was created. */
export function auditCells(
  row: AuditStamp,
  { createdBy = true }: AuditColumnOptions = {},
): ReactElement[] {
  const cells = [
    <TableCell key="created-on" className="text-sm text-muted-foreground">
      {row.createdAt ? <DateTimeStack value={row.createdAt} /> : <NotRecorded />}
    </TableCell>,
    <TableCell key="updated-on" className="text-sm text-muted-foreground">
      {row.updatedAt && wasUpdated(row.createdAt, row.updatedAt) ? (
        <DateTimeStack value={row.updatedAt} />
      ) : null}
    </TableCell>,
    <TableCell key="created-by" className="truncate text-sm" title={row.createdByName ?? undefined}>
      {row.createdByName ?? <NotRecorded />}
    </TableCell>,
  ];
  return createdBy ? cells : cells.slice(0, 2);
}
