import { Progress } from '@/components/ui/progress';
import type { FormPage } from '@/features/formBuilder/pageFlow';

interface FormPageProgressBarProps {
  pages: FormPage[];
  currentIndex: number;
  furthestIndex: number;
  progressPct: number;
  onPageClick: (index: number) => void;
}

/** Page-by-page progress for a paginated form — a fill bar plus clickable
 * labels for already-visited pages, shown above the field area whenever
 * `useFormPagination` reports `isPaginated`. */
export function FormPageProgressBar({
  pages,
  currentIndex,
  furthestIndex,
  progressPct,
  onPageClick,
}: FormPageProgressBarProps) {
  return (
    <div className="shrink-0 space-y-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Page {currentIndex + 1} of {pages.length}
          {pages[currentIndex]?.title ? ` — ${pages[currentIndex].title}` : ''}
        </span>
        <span>{progressPct}%</span>
      </div>
      <Progress value={progressPct} />
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {pages.map((page, idx) => {
          const visited = idx <= furthestIndex;
          const active = idx === currentIndex;
          return (
            <button
              key={page.key}
              type="button"
              disabled={!visited}
              onClick={() => onPageClick(idx)}
              className={`text-[11px] ${
                active
                  ? 'font-semibold text-primary'
                  : visited
                    ? 'text-muted-foreground hover:text-foreground'
                    : 'text-muted-foreground/50 cursor-not-allowed'
              }`}
            >
              {idx + 1}. {page.title}
            </button>
          );
        })}
      </div>
    </div>
  );
}
