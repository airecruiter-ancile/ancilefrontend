import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';

/**
 * The end of self-registration. `active` — the forms submit already
 * activated the account (the usual case: a self-registered client has no
 * staff "Activate" step to wait for); otherwise it's left for staff to
 * finish, and says so. Theme tokens, so it reads in dark mode too.
 */
export function CompleteStep({ active = false }: { active?: boolean }) {
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h2 className="text-xl font-semibold text-foreground">
        {active ? 'Your account is active' : 'Registration Submitted'}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {active
          ? 'Your payment has been received and your account is set up.'
          : 'Your payment has been received and your onboarding details are under review. An Ancile team member will activate your account within 1 business day.'}
      </p>
      <div className="mt-4 rounded-lg border border-border bg-muted/40 px-4 py-3 text-left text-sm text-muted-foreground">
        {active
          ? 'Your registered primary contact will receive access credentials for the Funnel application via email invitation.'
          : 'After activation, your registered primary contact will receive access credentials for the Funnel application via email invitation.'}
      </div>
      <Button asChild className="mt-6">
        <Link to="/login">Return to Login</Link>
      </Button>
    </div>
  );
}
