import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

/**
 * One titled JSON/text block in a log detail dialog (Error log, Sync log,
 * Audit log): pretty-printed, scrolls on its own, with a Copy button.
 * Strings are shown as-is; anything else is JSON-formatted.
 */
export function LogPayloadSection({
  title,
  value,
  tone = 'default',
}: {
  title: string;
  value: unknown;
  tone?: 'default' | 'error';
}) {
  const [copied, setCopied] = useState(false);
  const empty = value === null || value === undefined || value === '';
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);

  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase text-muted-foreground">{title}</h4>
        {!empty ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        ) : null}
      </div>
      {empty ? (
        <p className="text-xs text-muted-foreground">None</p>
      ) : (
        <pre
          className={`max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md border p-3 font-mono text-[11px] leading-relaxed ${
            tone === 'error' ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'bg-muted/40'
          }`}
        >
          {text}
        </pre>
      )}
    </section>
  );
}

/** Fixed size for every log detail dialog, whatever the entry holds. */
export const LOG_DETAIL_DIALOG_CLASS = 'flex h-[calc(var(--vh)*80)] max-h-[720px] flex-col sm:max-w-3xl';
