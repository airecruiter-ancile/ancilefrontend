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
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h2 className="text-xl font-semibold">Client activated successfully</h2>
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
