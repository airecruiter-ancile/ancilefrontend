import { format } from 'date-fns';

import { EmptyValue } from '@/components/EmptyValue';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import type { BmSession } from '@/features/auth/authSlice';

interface AccountProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: BmSession;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3 border-b last:border-0">
      <span className="detail-label">{label}</span>
      <span className="detail-value text-right">{value}</span>
    </div>
  );
}

function formatLastLogin(iso?: string): React.ReactNode {
  if (!iso) return <EmptyValue />;
  try {
    return format(new Date(iso), 'MM-dd-yyyy, h:mm a');
  } catch {
    return <EmptyValue />;
  }
}

export function AccountProfileDialog({
  open,
  onOpenChange,
  session,
}: AccountProfileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[480px] gap-0 p-0">
        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-4">
          <DialogTitle className="card-title">Admin Profile</DialogTitle>
        </DialogHeader>

        {/* Avatar + name + email */}
        <div className="flex flex-col items-center px-6 py-4">
          <Avatar className="h-20 w-20 mb-4">
            <AvatarFallback className="text-2xl font-bold bg-primary text-primary-foreground">
              {session.initials}
            </AvatarFallback>
          </Avatar>
          <div className="text-[16px] font-bold text-foreground">{session.displayName}</div>
          <div className="mt-1 page-desc">{session.email}</div>
        </div>

        <Separator />

        {/* Detail rows */}
        <div className="px-6 py-2">
          <Row
            label="Role"
            value={
              session.roles?.[0] ? (
                <Badge variant="info" className="normal-case font-semibold tracking-normal text-xs">
                  {session.roles[0]}
                </Badge>
              ) : <EmptyValue />
            }
          />
          <Row label="Department" value={<EmptyValue />} />
          <Row label="Last Login" value={formatLastLogin(session.lastLoginAt)} />
          <Row label="Authentication" value="Microsoft SSO" />
        </div>

        {/* Bottom padding so content doesn't feel cut off */}
        <div className="pb-4" />
      </DialogContent>
    </Dialog>
  );
}
