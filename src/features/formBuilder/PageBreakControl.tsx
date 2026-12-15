import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

/**
 * The Heading / Sub heading "Start a new page here" setting. At the very top
 * of the form (`canStartPage` false — see pageFlow.ts) it can't do anything,
 * since the form already starts on page 1: the switch is then disabled and
 * shown off. The stored flag is left as it is, so it applies again if a field
 * is later added above the heading.
 */
export function PageBreakControl({
  checked,
  onChange,
  canStartPage = true,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  canStartPage?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-dashed px-2.5 py-2">
      <div>
        <Label htmlFor="fld-page-break">Start a new page here</Label>
        <p className="text-[11px] text-muted-foreground">
          {canStartPage
            ? 'Splits a long form into pages — this field becomes the first field of a new page, with a progress bar shown while filling it out.'
            : 'This heading is at the top of the form, which is already page 1. Use this on a heading further down to start page 2.'}
        </p>
      </div>
      <Switch
        id="fld-page-break"
        checked={canStartPage && checked}
        disabled={!canStartPage}
        onCheckedChange={onChange}
      />
    </div>
  );
}
