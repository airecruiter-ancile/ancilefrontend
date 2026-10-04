import { Progress } from '@/components/ui/progress';
import type { FormPage } from '@/features/formBuilder/pageFlow';

interface FormPageProgressBarProps {
  pages: FormPage[];
  currentIndex: number;
  furthestIndex: number;
  progressPct: number;
  onPageClick: (index: number) => void;
}

/** Page-by-page progress for a paginated form — a fill bar shown above the
 * field area whenever `useFormPagination` reports `isPaginated`. */
export function FormPageProgressBar({
  pages,
  currentIndex,
  progressPct,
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
    </div>
  );
}
