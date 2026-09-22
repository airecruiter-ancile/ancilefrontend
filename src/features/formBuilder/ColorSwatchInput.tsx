import { Input } from '@/components/ui/input';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

interface ColorSwatchInputProps {
  /** Hex color, e.g. "#ffffff", or null/undefined for "unset". */
  value?: string | null;
  onChange: (value: string | null) => void;
  fallback: string;
  id?: string;
  disabled?: boolean;
}

/**
 * A native `<input type="color">` swatch synced with a text hex input — the
 * first color picker in this app, so kept deliberately simple: no new
 * dependency, no popover/palette library. `fallback` is the color shown in
 * the swatch and used to seed the text field when `value` is unset, so the
 * swatch is never blank — but `fallback` itself is never written back via
 * `onChange` until the admin actually edits something.
 */
export function ColorSwatchInput({ value, onChange, fallback, id, disabled }: ColorSwatchInputProps) {
  const display = value && HEX_COLOR.test(value) ? value : fallback;

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label="Pick a color"
        value={display}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-9 shrink-0 cursor-pointer rounded-md border border-input p-1 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={id}
        value={value ?? ''}
        placeholder={fallback}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value.trim();
          onChange(next.length === 0 ? null : next);
        }}
        className="font-mono text-xs"
      />
    </div>
  );
}
