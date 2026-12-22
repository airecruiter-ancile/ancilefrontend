import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { RichTextEditor } from '@/components/RichTextEditor';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toastPushed } from '@/features/ui/toastSlice';
import { isEmptyRichHtml, isRichHtml, plainTextToHtml, sanitizeRichHtml } from '@/lib/richText';

interface ParagraphContentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Current paragraph content — HTML, or legacy plain text. */
  value: string;
  /** Receives sanitized HTML ('' when the editor was emptied). */
  onApply: (html: string) => void;
}

/**
 * Full-size editor for a Paragraph field's content. Applying only updates
 * the field's draft — the properties panel's "Update Field" still saves it,
 * same as every other property.
 */
export function ParagraphContentDialog({ open, onOpenChange, value, onApply }: ParagraphContentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(var(--vh)*90)] max-w-4xl flex-col">
        <DialogHeader>
          <DialogTitle>Paragraph content</DialogTitle>
          <DialogDescription>
            Use headings, numbered lists and bold text to lay out terms or instructions, or upload an
            existing .html file. Scripts, images and embedded content are removed.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so each opening starts from the saved value. */}
        {open ? (
          <ParagraphEditorBody value={value} onApply={onApply} onCancel={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ParagraphEditorBody({
  value,
  onApply,
  onCancel,
}: {
  value: string;
  onApply: (html: string) => void;
  onCancel: () => void;
}) {
  const dispatch = useAppDispatch();
  const [initialHtml] = useState(() =>
    isRichHtml(value) ? sanitizeRichHtml(value) : value ? plainTextToHtml(value) : '',
  );
  const [html, setHtml] = useState(initialHtml);

  return (
    <>
      <RichTextEditor
        initialHtml={initialHtml}
        onChange={setHtml}
        onUploadError={(message) => dispatch(toastPushed({ variant: 'destructive', message }))}
        className="h-[calc(var(--vh)*60)]"
      />
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={() => onApply(isEmptyRichHtml(html) ? '' : sanitizeRichHtml(html))}>
          Apply
        </Button>
      </DialogFooter>
    </>
  );
}
