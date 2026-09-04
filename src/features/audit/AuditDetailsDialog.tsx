import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import type { AuditLogEntry } from '@/types/domain';

interface Props {
  entry: AuditLogEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// entry.before/after are already-JSON.stringify'd strings (see
// features/audit/api.ts's toFrontendEntry) — re-parse + re-stringify with
// indentation just for display here. Falls back to the raw string if it's
// ever not valid JSON, rather than crashing the dialog.
function prettyJson(value: string | undefined): string | null {
  if (value === undefined) return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export function AuditDetailsDialog({ entry, open, onOpenChange }: Props) {
  const before = entry ? prettyJson(entry.before) : null;
  const after = entry ? prettyJson(entry.after) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{entry?.action}</DialogTitle>
        </DialogHeader>

        {entry ? (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto py-1 text-sm">
            <p>{entry.summary}</p>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <DetailField label="Entity">{entry.entity}</DetailField>
              <DetailField label="Actor">{entry.actor}</DetailField>
              <DetailField label="Actor kind">{entry.actorKind}</DetailField>
              <DetailField label="IP">{entry.ip ?? '—'}</DetailField>
              <DetailField label="Occurred">
                {formatDate(entry.occurredAt, 'dd MMM yyyy, HH:mm:ss')}
              </DetailField>
            </div>

            {before !== null || after !== null ? (
              <div className="space-y-3">
                {before !== null && (
                  <div>
                    <div className="mb-1 text-xs font-semibold text-muted-foreground">Before</div>
                    <pre className="whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">
                      {before}
                    </pre>
                  </div>
                )}
                {after !== null && (
                  <div>
                    <div className="mb-1 text-xs font-semibold text-muted-foreground">After</div>
                    <pre className="whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">
                      {after}
                    </pre>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-muted-foreground">{label}</div>
      <div className="font-medium text-foreground">{children}</div>
    </div>
  );
}
