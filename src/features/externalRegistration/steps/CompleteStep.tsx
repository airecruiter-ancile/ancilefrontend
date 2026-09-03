import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';

export function CompleteStep() {
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h2 className="text-xl font-semibold text-slate-900">Registration Submitted</h2>
      <p className="mt-2 text-sm text-slate-600">
        Your payment has been received and your onboarding details are under review. An Ancile team member will
        activate your account within 1 business day.
      </p>
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm text-slate-600">
        After activation, your registered primary contact will receive access credentials for the Funnel application
        via email invitation.
      </div>
      <Button asChild className="mt-6">
        <Link to="/login">Return to Login</Link>
      </Button>
    </div>
  );
}
