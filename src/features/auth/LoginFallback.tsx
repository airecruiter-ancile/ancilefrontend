import { Skeleton } from '@/components/ui/skeleton';

/**
 * Login-shaped skeleton for the `/login` Suspense boundary. Matches the
 * two-region layout of `LoginPage` (dark header + white body) so the
 * transition to the real page doesn't jump.
 */
export function LoginFallback() {
  return (
    <div className="flex min-h-viewport items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-200">
        <div className="space-y-3 bg-slate-900 px-8 py-8">
          <Skeleton className="h-3 w-40 bg-slate-700" />
          <Skeleton className="h-8 w-56 bg-slate-700" />
          <Skeleton className="h-4 w-48 bg-slate-700" />
        </div>
        <div className="space-y-6 px-8 py-8">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="mx-auto h-4 w-56" />
        </div>
      </div>
    </div>
  );
}
