import { CheckCircle2, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';

interface SuccessStepProps {
  clientId: string;
  clientName: string;
  usersInvited: number;
  onOnboardAnother: () => void;
}

export function SuccessStep({
  clientId,
  clientName,
  usersInvited,
  onOnboardAnother,
}: SuccessStepProps) {
  return (
    <div className="mx-auto max-w-lg py-8 text-center">
      {/* A two-beat "ta-da" reveal — the circle pops in first, the checkmark
          a moment after, with a soft glow pulsing behind both (same halo
          technique WizardStepper's active step uses) — same tailwindcss-
          animate primitives (animate-in/zoom-in/fade-in/duration/delay) this
          app already uses everywhere else, just choreographed as two stages
          instead of one for a livelier, "order confirmed" feel. */}
      <div className="relative mx-auto mb-4 grid h-14 w-14 place-items-center">
        <span
          className="absolute -inset-4 rounded-full animate-pulse"
          style={{
            background:
              'radial-gradient(circle, rgba(16,185,129,0.35) 0%, rgba(16,185,129,0.16) 55%, rgba(16,185,129,0) 75%)',
          }}
        />
        <div className="relative grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 animate-in zoom-in-50 duration-500">
          <CheckCircle2 className="h-8 w-8 animate-in zoom-in-50 fade-in duration-300 delay-200 fill-mode-both" />
        </div>
      </div>
      <h2 className="text-xl font-semibold animate-in fade-in slide-in-from-bottom-2 duration-500 delay-300 fill-mode-both">
        Client activated successfully
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{clientName}</span> has
        been onboarded. Data has been pushed to ATS and Funnel. Invitation
        emails sent to {usersInvited} user(s).
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" onClick={onOnboardAnother}>
          Onboard another
        </Button>
        <Button asChild>
          <Link to={`/clients/${clientId}`}>
            <Eye className="mr-2 h-4 w-4" />
            View customer
          </Link>
        </Button>
      </div>
    </div>
  );
}
