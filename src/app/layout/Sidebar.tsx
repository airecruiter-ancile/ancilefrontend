import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Building2,
  ClipboardCheck,
  Contact,
  CreditCard,
  DollarSign,
  FileStack,
  FormInput,
  Gauge,
  LayoutDashboard,
  ListOrdered,
  Package as PackageIcon,
  RefreshCcw,
  Settings as SettingsIcon,
  Shield,
  ShieldCheck,
  Tags,
  Users,
  UsersRound,
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import { NavLink } from 'react-router-dom';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { UserMenu } from '@/app/layout/UserMenu';
import { selectPermissionSet, type Permission } from '@/features/auth/authSlice';
import { useSubscriptionChangeRequests } from '@/features/dashboard/subscriptionChangeRequests';
import { useGetDisplaySettingsQuery } from '@/features/settings/api';
import {
  mobileSidebarClosed,
  selectMobileSidebarOpen,
  selectSidebarCollapsed,
} from '@/features/ui/uiSlice';
import { cn } from '@/lib/utils';

type IconType = ComponentType<SVGProps<SVGSVGElement>>;

interface NavItem {
  to: string;
  label: string;
  icon: IconType;
  disabled?: boolean;
  /** Omitted = always visible (e.g. Dashboard). Must match the route's own
   * RequirePermission grant (router.tsx) so the sidebar never shows a link
   * the route then blocks, or hides one reachable directly by URL. */
  permission?: Permission;
  /** Exact-match only (NavLink's `end`) — for an item whose path is a
   * literal URL prefix of an unrelated shared detail route. "Companies"
   * (`/clients`) is the one case today: the Customer detail page lives at
   * `/clients/:id`, which is also reachable from the separate Clients
   * directory and other pages, so it must never light up "Companies" just
   * because the path happens to start the same way. */
  end?: boolean;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

/**
 * Section structure mirrors V2 prototype: Overview / Clients / Commercial /
 * Operations / Administration. `disabled` items remain in-tree so it's obvious
 * what's next up in the deferred queue.
 */
const navGroups: NavGroup[] = [
  {
    heading: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    heading: 'Clients',
    items: [
      { to: '/clients', label: 'Companies', icon: Building2, permission: 'companies:view', end: true },
      { to: '/client-contacts', label: 'Clients', icon: Contact, permission: 'clients:view' },
      { to: '/client-users', label: 'Client Users', icon: Users, permission: 'users:view' },
      { to: '/onboarding-requests', label: 'Onboarding Requests', icon: ClipboardCheck, permission: 'onboarding-requests:view' },
    ],
  },
  {
    heading: 'Commercial',
    items: [
      { to: '/products', label: 'Products', icon: PackageIcon, permission: 'products:view' },
      { to: '/package-categories', label: 'Package Categories', icon: Tags, permission: 'package-categories:view' },
      { to: '/packages', label: 'Packages', icon: DollarSign, permission: 'packages:view' },
      { to: '/subscriptions', label: 'Subscriptions', icon: RefreshCcw, permission: 'subscriptions:view' },
      { to: '/billing', label: 'Billing & Stripe', icon: CreditCard, permission: 'billing:view' },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/usage', label: 'Usage & Entitlements', icon: Gauge, permission: 'usage:view' },
      { to: '/notifications', label: 'Notifications', icon: Bell, permission: 'notifications:view' },
      { to: '/form-builder', label: 'Form Builder', icon: FormInput, permission: 'forms:view' },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { to: '/staff', label: 'Internal Staff', icon: UsersRound, permission: 'staff:view' },
      { to: '/roles', label: 'Roles & Permissions', icon: Shield, permission: 'roles:view' },
      { to: '/audit', label: 'Audit Log', icon: FileStack, permission: 'audit-log:view' },
      {
        to: '/api-error-log',
        label: 'Error Log',
        icon: AlertTriangle,
        permission: 'audit-log:view',
      },
      {
        to: '/api-integration-log',
        label: 'Sync Log',
        icon: ArrowLeftRight,
        permission: 'audit-log:view',
      },
      {
        to: '/queue-log',
        label: 'Queue Log',
        icon: ListOrdered,
        permission: 'audit-log:view',
      },
      { to: '/settings', label: 'Settings', icon: SettingsIcon, permission: 'settings:view' },
    ],
  },
];

export function Sidebar() {
  const mobileOpen = useAppSelector(selectMobileSidebarOpen);
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const permissionSet = useAppSelector(selectPermissionSet);
  const dispatch = useAppDispatch();
  // Settings → "Show Queue Log"; shown until the setting says otherwise.
  const showQueueLog = useGetDisplaySettingsQuery().data?.showQueueLog ?? true;
  // Dashboard shows how many subscription change requests wait for review.
  const pendingRequests =
    useSubscriptionChangeRequests({ skip: !permissionSet.has('subscriptions:view') }).count ?? 0;

  // Filter by permission (rbac-admin.spec.md B4), then drop any group left
  // with zero visible items so no empty section heading renders.
  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.permission || permissionSet.has(item.permission)) &&
          (item.to !== '/queue-log' || showQueueLog),
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-900/60 md:hidden"
          onClick={() => dispatch(mobileSidebarClosed())}
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col bg-sidebar text-sidebar-foreground shadow-xl transition-[width,transform] duration-200',
          // Mobile: full-width drawer that slides in/out; ignores `collapsed`.
          'w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          // Desktop: always visible; width shrinks to an icon rail when collapsed.
          'md:translate-x-0',
          collapsed ? 'md:w-16' : 'md:w-64',
        )}
        aria-label="Primary"
      >
        <div
          className={cn(
            'flex items-center border-b border-sidebar-accent py-5',
            collapsed ? 'md:justify-center md:px-2 px-5' : 'px-5',
          )}
        >
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </div>
            <div className={cn(collapsed && 'md:hidden')}>
              <div className="text-base font-bold tracking-wide">ANCILE</div>
              <div className="text-[11px] text-sidebar-muted">Business Manager</div>
            </div>
          </div>
        </div>

        <nav className={cn('flex-1 overflow-y-auto scrollbar-thin space-y-6', collapsed ? 'md:p-2 p-3' : 'p-3')}>
          {visibleGroups.map((group) => (
            <div key={group.heading}>
              <div
                className={cn(
                  'px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-sidebar-muted',
                  collapsed && 'md:hidden',
                )}
              >
                {group.heading}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.to}>
                    {item.disabled ? (
                      <div
                        className={cn(
                          'flex items-center gap-3 rounded-md py-2 text-sm text-sidebar-muted/60',
                          collapsed ? 'md:justify-center md:px-2 px-3' : 'px-3',
                        )}
                        title={collapsed ? item.label : 'Available in a future spec'}
                        aria-disabled
                      >
                        <item.icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span className={cn('flex-1 truncate', collapsed && 'md:hidden')}>
                          {item.label}
                        </span>
                        <span
                          className={cn(
                            'rounded bg-sidebar-accent px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider',
                            collapsed && 'md:hidden',
                          )}
                        >
                          Soon
                        </span>
                      </div>
                    ) : (
                      <NavLink
                        to={item.to}
                        end={item.to === '/' || item.end}
                        onClick={() => dispatch(mobileSidebarClosed())}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'relative flex items-center gap-3 rounded-lg py-2 text-sm transition-colors',
                            collapsed ? 'md:justify-center md:px-2 px-3' : 'px-3',
                            isActive
                              ? // Selected: a soft blue tile with a thin outline and a blue bar on the left.
                                'bg-blue-500/15 font-medium text-white ring-1 ring-inset ring-blue-400/30 before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-blue-500'
                              : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white',
                          )
                        }
                      >
                        <item.icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span className={cn('truncate', collapsed && 'md:hidden')}>
                          {item.label}
                        </span>
                        {item.to === '/' && pendingRequests > 0 ? (
                          <>
                            <span
                              className={cn(
                                'ml-auto rounded-full bg-amber-500 px-1.5 py-px text-[10px] font-semibold leading-4 text-white',
                                collapsed && 'md:hidden',
                              )}
                              title={`${pendingRequests} subscription change request${pendingRequests === 1 ? '' : 's'} pending review`}
                              aria-label={`${pendingRequests} pending`}
                            >
                              {pendingRequests}
                            </span>
                            {/* Collapsed rail: a dot on the icon instead. */}
                            <span
                              className={cn(
                                'absolute right-1.5 top-1.5 hidden h-2 w-2 rounded-full bg-amber-500',
                                collapsed && 'md:block',
                              )}
                              aria-hidden
                            />
                          </>
                        ) : null}
                      </NavLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div
          className={cn(
            'border-t border-sidebar-accent',
            collapsed ? 'md:p-1.5 p-2' : 'p-2',
          )}
        >
          <UserMenu collapsed={collapsed} />
        </div>
      </aside>
    </>
  );
}
