import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { endSessionForInactivity, formatCountdown } from '@/features/auth/sessionEnd';
import { useIdleSession } from '@/features/auth/useIdleSession';
import { useSignOut } from '@/features/auth/useSignOut';
import { sessionIdleTimeoutSeconds } from '@/lib/auth/tokenManager';

/**
 * Signs staff out after the session's idle limit, offering to stay signed in
 * during the last two minutes (dpop-session-security.spec.md, "Idle timeout
 * warning"). Mounted once in AppShell, so only while signed in.
 */
export function IdleSessionGuard() {
  const signOut = useSignOut();
  const { secondsLeft, stayActive } = useIdleSession({
    idleTimeoutSeconds: sessionIdleTimeoutSeconds(),
    onTimeout: () => void endSessionForInactivity(),
  });

  return (
    <Dialog
      open={secondsLeft !== null}
      onOpenChange={(open) => {
        if (!open) stayActive();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Are you still there?</DialogTitle>
          <DialogDescription>
            For your security you will be signed out after a period of inactivity.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Signing out in{' '}
          <span className="font-semibold tabular-nums text-foreground">
            {formatCountdown(secondsLeft ?? 0)}
          </span>
          .
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={signOut}>
            Sign out
          </Button>
          <Button onClick={stayActive} autoFocus>
            Stay signed in
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
