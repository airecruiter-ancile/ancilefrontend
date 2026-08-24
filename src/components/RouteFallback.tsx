import { Skeleton } from '@/components/ui/skeleton';

/**
 * Uniform fallback for React.lazy route boundaries. Constitution:
 * no visible blank state longer than 200ms; use skeletons, not spinners.
 */
export function RouteFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96" />
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}
