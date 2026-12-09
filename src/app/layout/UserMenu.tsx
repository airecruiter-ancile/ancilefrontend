import { ChevronsUpDown, LogOut, UserRound } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { AccountProfileDialog } from '@/app/layout/AccountProfileDialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { postLogout } from '@/features/auth/api';
import { selectSession, sessionCleared } from '@/features/auth/authSlice';
import { clearStoredWizardDraft } from '@/features/onboarding/wizardDraftStorage';
import { cn } from '@/lib/utils';

interface UserMenuProps {
  collapsed: boolean;
}

export function UserMenu({ collapsed }: UserMenuProps) {
  const session = useAppSelector(selectSession);
  const dispatch = useAppDispatch();
  const [profileOpen, setProfileOpen] = useState(false);

  // Revokes the session server-side and wipes the in-memory token; an SSO
  // session then continues to Microsoft's sign-out page, which returns to
  // /login (dpop-session-security.spec.md, "Logout").
  const handleLogout = () => {
    clearStoredWizardDraft();
    postLogout()
      .catch(() => null)
      .then((logoutUrl) => {
        dispatch(sessionCleared());
        if (logoutUrl) window.location.href = logoutUrl;
      });
  };

  if (!session) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            'flex w-full items-center gap-2 rounded-md text-left transition-colors outline-none',
            'hover:bg-sidebar-accent focus-visible:bg-sidebar-accent',
            collapsed ? 'md:justify-center md:p-1.5 p-1.5' : 'p-1.5',
          )}
        >
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="text-xs">{session.initials}</AvatarFallback>
          </Avatar>
          <div className={cn('min-w-0 flex-1 leading-tight', collapsed && 'md:hidden')}>
            <div className="truncate text-sm font-semibold text-sidebar-foreground">
              {session.displayName}
            </div>
            <div className="truncate text-xs text-sidebar-muted">{session.roles?.[0]}</div>
          </div>
          <ChevronsUpDown
            className={cn(
              'h-3.5 w-3.5 shrink-0 text-sidebar-muted',
              collapsed && 'md:hidden',
            )}
            aria-hidden
          />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          side="right"
          align="end"
          sideOffset={8}
          alignOffset={-12}
          className="w-64 border-sidebar-accent bg-sidebar pb-2 text-sidebar-foreground"
        >
          {/* User info header */}
          <div className="flex items-center gap-3 p-2">
            <Avatar className="h-10 w-10 shrink-0">
              <AvatarFallback>{session.initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-sm font-semibold text-sidebar-foreground">
                {session.displayName}
              </div>
              <div className="truncate text-xs text-sidebar-muted">{session.email}</div>
            </div>
          </div>

          <DropdownMenuSeparator className="bg-sidebar-accent" />

          {/* Account — opens profile dialog */}
          <DropdownMenuItem
            onSelect={() => setProfileOpen(true)}
            className="focus:bg-sidebar-accent focus:text-sidebar-foreground"
          >
            <UserRound className="h-4 w-4" aria-hidden />
            <span>Account</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator className="bg-sidebar-accent" />

          {/* Log out */}
          <DropdownMenuItem
            onSelect={handleLogout}
            className="text-red-400 focus:bg-sidebar-accent focus:text-red-400"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            <span>Log out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Profile dialog — rendered outside the DropdownMenu to avoid Radix portal conflicts */}
      <AccountProfileDialog
        open={profileOpen}
        onOpenChange={setProfileOpen}
        session={session}
      />
    </>
  );
}
