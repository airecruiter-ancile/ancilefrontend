import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';

import { useAppSelector } from '@/app/hooks';
import { selectHasPermission, type Permission } from '@/features/auth/authSlice';
import { Card, CardContent } from '@/components/ui/card';

interface RequirePermissionProps {
  permission: Permission;
  children: ReactNode;
}

/**
 * Route-level RBAC guard. Renders a permission-denied panel (never a blank
 * page or redirect loop) when the current session lacks `permission`.
 */
export function RequirePermission({ permission, children }: RequirePermissionProps) {
  const allowed = useAppSelector(selectHasPermission(permission));
  // Bypassed in local dev so engineers don't need a fully-seeded RBAC setup
  // to work on protected routes; every other build enforces it normally.
  if (!import.meta.env.DEV && !allowed) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="rounded-full bg-muted p-3">
              <Lock className="h-6 w-6 text-muted-foreground" aria-hidden />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Permission required</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Your role does not include the{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-xs">{permission}</code>{' '}
                permission. Ask a Super Admin to grant access.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
