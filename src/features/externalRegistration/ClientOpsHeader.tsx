import { ChevronDown, Menu, Moon, Sun } from 'lucide-react';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

interface ClientOpsHeaderProps {
  isDark: boolean;
  onToggleDark: () => void;
}

/**
 * Top navbar for the "Client Operations" branded look — logo mark, "Help
 * center", a dark-mode toggle, and a decorative admin avatar/label. This is
 * a public, unauthenticated route (no real session behind it), so the
 * avatar/"Administrator"/"Help center" bits are static chrome matching the
 * approved mockups, not wired to any real menu or link.
 */
export function ClientOpsHeader({ isDark, onToggleDark }: ClientOpsHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:h-16 sm:px-6">
      <div className="flex items-center gap-2.5">
        <ClientOpsLogoMark />
        <span className="text-xs font-extrabold uppercase tracking-wider text-foreground sm:text-sm">
          Client Operations
        </span>
      </div>

      {/* Below sm: collapses to a single decorative hamburger icon (matches
          the mobile mockup) instead of the full Help center/avatar group. */}
      <div className="hidden items-center gap-5 sm:flex">
        <span className="text-sm text-muted-foreground">Help center</span>
        <Button type="button" variant="ghost" size="icon" onClick={onToggleDark} aria-label="Toggle dark mode">
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <div className="flex items-center gap-2">
          <Avatar className="h-7 w-7">
            <AvatarFallback className="bg-primary text-primary-foreground">A</AvatarFallback>
          </Avatar>
          <span className="text-sm font-medium text-foreground">Administrator</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </div>
      </div>

      <div className="flex items-center gap-1 sm:hidden">
        <Button type="button" variant="ghost" size="icon" onClick={onToggleDark} aria-label="Toggle dark mode">
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Menu">
          <Menu className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}

/** Abstract brand mark — an orange rounded square with a white corner
 * notch. Hand-authored inline SVG since no logo asset exists yet and this
 * isn't a standard icon lucide-react would have. */
function ClientOpsLogoMark() {
  return (
    <svg viewBox="0 0 30 30" fill="none" aria-hidden="true" className="h-[26px] w-[26px] sm:h-[30px] sm:w-[30px]">
      <rect width="30" height="30" rx="7" fill="hsl(var(--primary))" />
      <rect x="16" y="4" width="10" height="10" rx="2.5" fill="hsl(var(--primary-foreground))" />
    </svg>
  );
}
