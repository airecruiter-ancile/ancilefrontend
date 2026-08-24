import type { ReactNode } from 'react';

import { useAppSelector } from '@/app/hooks';
import { selectHasPermission, type Permission } from '@/features/auth/authSlice';

interface CanProps {
  permission: Permission;
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Declarative RBAC gate. Constitution: RBAC is checked declaratively, not by
 * reading permissions in components (`.ai-context/constitution.md`).
 *
 * Renders `children` when the current session holds `permission`. Otherwise
 * renders `fallback` (default: nothing).
 */
export function Can({ permission, fallback = null, children }: CanProps) {
  const allowed = useAppSelector(selectHasPermission(permission));
  return <>{allowed ? children : fallback}</>;
}
