import { useMemo } from 'react';

import { isRichHtml, sanitizeRichHtml } from '@/lib/richText';
import { cn } from '@/lib/utils';

/**
 * Read-only render of a Paragraph field's content — sanitized HTML for rich
 * text, or the legacy plain-text form with its line breaks kept.
 */
export function RichTextContent({ value, className }: { value: string; className?: string }) {
  const html = useMemo(() => (isRichHtml(value) ? sanitizeRichHtml(value) : null), [value]);

  if (html === null) {
    return <p className={cn('whitespace-pre-line text-sm text-muted-foreground', className)}>{value}</p>;
  }
  return (
    <div
      className={cn('rich-text text-sm text-muted-foreground', className)}
      // Sanitized against an allowlist in sanitizeRichHtml.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
