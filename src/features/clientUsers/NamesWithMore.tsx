import { EmptyValue } from '@/components/EmptyValue';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

/**
 * A table cell's list of names kept short: the first name in full (wrapping
 * onto a second line when it doesn't fit) and a "+N" chip for the rest. Hovering or focusing the
 * chip lists the other names, scrolling when there are many — a migrated ATS user
 * can be on 50+ clients across many companies.
 */
export function NamesWithMore({ names, label }: { names: string[]; label: string }) {
  const unique = [...new Set(names.filter(Boolean))];
  const [first, ...rest] = unique;
  if (first === undefined) {
    return <EmptyValue />;
  }

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {/* Shown whole: wraps onto the next line instead of being cut off. Only
          this one name is printed, so the row stays short. */}
      <span className="min-w-0 [overflow-wrap:anywhere]" title={first}>
        {first}
      </span>
      {rest.length > 0 && (
        <TooltipProvider delayDuration={200}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`Show ${rest.length} more ${label}`}
                className="shrink-0 cursor-default rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                +{rest.length}
              </button>
            </TooltipTrigger>
            {/* Only the names the "+N" stands for — the first is already in the cell. */}
            <TooltipContent className="max-h-64 max-w-xs space-y-0.5 overflow-y-auto">
              {rest.map((name) => (
                <div key={name}>{name}</div>
              ))}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
}
