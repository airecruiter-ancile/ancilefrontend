import { X } from 'lucide-react';

import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export interface MultiSelectOption {
  id: string;
  label: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** Deterministic chip color per option id — same option always renders the same color. */
  chipVariant?: (id: string) => BadgeProps['variant'];
  disabled?: boolean;
}

const DEFAULT_CHIP_VARIANTS: NonNullable<BadgeProps['variant']>[] = [
  'secondary',
  'info',
  'purple',
  'success',
  'warning',
];

function defaultChipVariant(id: string): BadgeProps['variant'] {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return DEFAULT_CHIP_VARIANTS[hash % DEFAULT_CHIP_VARIANTS.length];
}

/** Chip-based multi-select: selected options render as removable badges, a
 * dropdown of checkboxes adds/removes the rest. No existing primitive in
 * this codebase did this (StaffFormDialog/AddClientUserDialog only use
 * plain checkbox lists) — built from Badge + DropdownMenu, both already
 * used elsewhere, rather than adding a new component library dependency. */
export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder = 'Select options',
  chipVariant = defaultChipVariant,
  disabled = false,
}: MultiSelectProps) {
  const selectedOptions = options.filter((o) => selected.includes(o.id));

  const toggle = (id: string, checked: boolean) => {
    onChange(checked ? [...selected, id] : selected.filter((s) => s !== id));
  };

  return (
    <div className="space-y-2">
      <div
        className={cn(
          'flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background p-2 min-h-10',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        {selectedOptions.length === 0 ? (
          <span className="px-1 text-sm text-muted-foreground">{placeholder}</span>
        ) : (
          selectedOptions.map((o) => (
            <Badge key={o.id} variant={chipVariant(o.id)} className="gap-1 normal-case">
              {o.label}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => toggle(o.id, false)}
                  aria-label={`Remove ${o.label}`}
                  className="rounded-full hover:opacity-70"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          ))
        )}

        {!disabled && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="ml-auto h-6 px-2 text-xs">
                + Add
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
              {options.map((o) => (
                <DropdownMenuCheckboxItem
                  key={o.id}
                  checked={selected.includes(o.id)}
                  onCheckedChange={(checked) => toggle(o.id, checked === true)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {o.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
