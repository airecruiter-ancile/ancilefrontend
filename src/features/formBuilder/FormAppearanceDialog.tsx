import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ColorSwatchInput } from '@/features/formBuilder/ColorSwatchInput';
import { FormThankYouScreen } from '@/features/formBuilder/FormThankYouScreen';
import { useUpdateFormAppearanceMutation } from '@/features/formBuilder/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { FormTemplate } from '@/types/domain';

interface FormAppearanceDialogProps {
  form: FormTemplate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface AppearanceDraft {
  /** Off = both width and height are Auto (today's default look), and
   * their inputs are disabled — not just empty, so a leftover typed value
   * can't sneak into a save while size editing is turned off. */
  customSize: boolean;
  widthPx: string;
  heightPx: string;
  backgroundColor: string | null;
  borderWidth: FormTemplate['borderWidth'];
  thankYouEnabled: boolean;
  thankYouHeading: string;
  thankYouMessage: string;
  thankYouAccentColor: string | null;
}

function draftFromForm(form: FormTemplate): AppearanceDraft {
  return {
    customSize: form.widthPx != null || form.heightPx != null,
    widthPx: form.widthPx != null ? String(form.widthPx) : '',
    heightPx: form.heightPx != null ? String(form.heightPx) : '',
    backgroundColor: form.backgroundColor ?? null,
    borderWidth: form.borderWidth ?? null,
    thankYouEnabled: form.thankYouEnabled ?? false,
    thankYouHeading: form.thankYouHeading ?? '',
    thankYouMessage: form.thankYouMessage ?? '',
    thankYouAccentColor: form.thankYouAccentColor ?? null,
  };
}

/** Form Builder's "Appearance" settings — width/height/background for the
 * rendered (fill-out) form, plus an optional animated thank-you screen
 * shown after submission. Mirrors FormEditor.tsx's existing Preview dialog
 * structure (Dialog/DialogHeader/DialogFooter). */
export function FormAppearanceDialog({ form, open, onOpenChange }: FormAppearanceDialogProps) {
  const dispatch = useAppDispatch();
  const [draft, setDraft] = useState<AppearanceDraft>(() => draftFromForm(form));
  const [updateAppearance, { isLoading }] = useUpdateFormAppearanceMutation();

  // Re-seed the draft from the latest saved values every time the dialog
  // opens (or a different template is being edited) — not on every keystroke.
  useEffect(() => {
    if (open) setDraft(draftFromForm(form));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.id]);

  const handleSave = async () => {
    const widthPx = draft.customSize && draft.widthPx.trim() ? Number(draft.widthPx) : null;
    const heightPx = draft.customSize && draft.heightPx.trim() ? Number(draft.heightPx) : null;
    try {
      await updateAppearance({
        formId: form.id,
        widthPx,
        heightPx,
        backgroundColor: draft.backgroundColor,
        borderWidth: draft.borderWidth,
        thankYouEnabled: draft.thankYouEnabled,
        thankYouHeading: draft.thankYouHeading.trim() || null,
        thankYouMessage: draft.thankYouMessage.trim() || null,
        thankYouAccentColor: draft.thankYouAccentColor,
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: 'Appearance settings saved.' }));
      onOpenChange(false);
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Could not save appearance settings.' }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.name} — Appearance</DialogTitle>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto py-1 pr-1">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Size &amp; background
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="appearance-custom-size" className="text-xs font-normal text-muted-foreground">
                  Custom size
                </Label>
                <Switch
                  id="appearance-custom-size"
                  checked={draft.customSize}
                  onCheckedChange={(next) =>
                    setDraft((d) => ({
                      ...d,
                      customSize: next,
                      // Turning it off reverts both to Auto immediately —
                      // not just hiding a leftover typed value.
                      ...(!next && { widthPx: '', heightPx: '' }),
                    }))
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="appearance-width">Width (px)</Label>
                <Input
                  id="appearance-width"
                  type="number"
                  min={200}
                  max={2000}
                  placeholder="Auto"
                  disabled={!draft.customSize}
                  value={draft.widthPx}
                  onChange={(e) => setDraft((d) => ({ ...d, widthPx: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="appearance-height">Height (px)</Label>
                <Input
                  id="appearance-height"
                  type="number"
                  min={200}
                  max={4000}
                  placeholder="Auto"
                  disabled={!draft.customSize}
                  value={draft.heightPx}
                  onChange={(e) => setDraft((d) => ({ ...d, heightPx: e.target.value }))}
                />
              </div>
            </div>
            {draft.customSize && draft.heightPx.trim() && (
              <p className="text-[11px] text-muted-foreground">
                The form scrolls internally past this height — same as the Form Builder's own canvas.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Background color</Label>
                <ColorSwatchInput
                  value={draft.backgroundColor}
                  onChange={(v) => setDraft((d) => ({ ...d, backgroundColor: v }))}
                  fallback="#ffffff"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="appearance-border">Border</Label>
                <Select
                  value={draft.borderWidth ?? '__none__'}
                  onValueChange={(v) =>
                    setDraft((d) => ({
                      ...d,
                      borderWidth: v === '__none__' ? null : (v as FormTemplate['borderWidth']),
                    }))
                  }
                >
                  <SelectTrigger id="appearance-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    <SelectItem value="thin">Thin</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t pt-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="appearance-thankyou">Show a thank-you screen after this form is submitted</Label>
              <Switch
                id="appearance-thankyou"
                checked={draft.thankYouEnabled}
                onCheckedChange={(next) => setDraft((d) => ({ ...d, thankYouEnabled: next }))}
              />
            </div>
            {draft.thankYouEnabled && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="appearance-ty-heading">Heading</Label>
                  <Input
                    id="appearance-ty-heading"
                    placeholder="Thank you!"
                    value={draft.thankYouHeading}
                    onChange={(e) => setDraft((d) => ({ ...d, thankYouHeading: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="appearance-ty-message">Message</Label>
                  <Textarea
                    id="appearance-ty-message"
                    rows={2}
                    placeholder="Your responses have been submitted."
                    value={draft.thankYouMessage}
                    onChange={(e) => setDraft((d) => ({ ...d, thankYouMessage: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Accent color</Label>
                  <ColorSwatchInput
                    value={draft.thankYouAccentColor}
                    onChange={(v) => setDraft((d) => ({ ...d, thankYouAccentColor: v }))}
                    fallback="#10b981"
                  />
                </div>
                <div className="rounded-md border bg-muted/30">
                  <div className="border-b px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Preview
                  </div>
                  <FormThankYouScreen
                    heading={draft.thankYouHeading}
                    message={draft.thankYouMessage}
                    accentColor={draft.thankYouAccentColor}
                  />
                </div>
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button size="sm" onClick={handleSave} disabled={isLoading}>
            {isLoading ? 'Saving…' : 'Save appearance settings'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
