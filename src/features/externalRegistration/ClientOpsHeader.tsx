import { Moon, Sun } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface ClientOpsHeaderProps {
  isDark: boolean;
  onToggleDark: () => void;
}

/**
 * Top navbar for the public "Client Onboarding" registration page — logo
 * mark and wordmark on the left, a dark-mode toggle on the right. This is a
 * public, unauthenticated route, so there's no user menu or navigation.
 */
export function ClientOpsHeader({ isDark, onToggleDark }: ClientOpsHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:h-16 sm:px-6">
      <div className="flex items-center gap-2.5">
        <ClientOpsLogoMark />
        <span className="text-xs font-extrabold uppercase tracking-wider text-foreground sm:text-sm">
          Client Onboarding
        </span>
      </div>

      <Button type="button" variant="ghost" size="icon" onClick={onToggleDark} aria-label="Toggle dark mode">
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
    </header>
  );
}

/** Abstract brand mark — an orange rounded square with a white corner
 * notch. Hand-authored inline SVG since no logo asset exists yet and this
 * isn't a standard icon lucide-react would have. */
export function ClientOpsLogoMark() {
  return (
    <svg viewBox="0 0 30 30" fill="none" aria-hidden="true" className="h-[26px] w-[26px] sm:h-[30px] sm:w-[30px]">
      <rect width="30" height="30" rx="7" fill="hsl(var(--primary))" />
      <rect x="16" y="4" width="10" height="10" rx="2.5" fill="hsl(var(--primary-foreground))" />
    </svg>
  );
}
