import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGetRolesDropdownQuery } from '@/features/roles/api';
import type { NotificationTrigger } from '@/types/domain';

const CHANNEL_LABEL: Record<NotificationTrigger['channel'], string> = {
  email: 'Email',
  inapp: 'Internal',
  both: 'Both',
};

export interface EditTriggerInput {
  description: string;
  channel: NotificationTrigger['channel'];
  roleIds: string[];
}

interface EditTriggerDialogProps {
  trigger: NotificationTrigger;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: EditTriggerInput) => void | Promise<void>;
  saving?: boolean;
}

/**
 * Same layout as AddTriggerDialog (event key, description, channel, target
 * roles) so editing an existing trigger and creating a new one look like
 * the same form — but Event key is read-only here: it's the literal string
 * a developer hardcoded at a notificationLog.record({ eventKey }) call site
 * elsewhere in business logic, so changing it here would silently detach
 * this row from the code that actually fires it.
 */
export function EditTriggerDialog({ trigger, open, onOpenChange, onSave, saving }: EditTriggerDialogProps) {
  const rolesQ = useGetRolesDropdownQuery();
  // Parent renders this with `key={trigger.id}` (same convention the old
  // EditTriggerRolesDialog used), so React remounts a fresh instance and
  // re-runs this initializer whenever a different trigger row is opened.
  const [description, setDescription] = useState(trigger.description);
  const [channel, setChannel] = useState<NotificationTrigger['channel']>(trigger.channel);
  const [roleIds, setRoleIds] = useState<string[]>(trigger.roleIds);

  const roleOptions = (rolesQ.data ?? []).map((r) => ({ id: r.id, label: r.name }));

  const trimmedDescription = description.trim();
  const canSave = trimmedDescription.length > 0 && !saving;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit notification trigger</DialogTitle>
          <DialogDescription>
            Update the description, delivery channel, and target roles for this event.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="trg-event-key-edit">Event key</Label>
            <Input id="trg-event-key-edit" value={trigger.event} disabled readOnly />
            <p className="text-xs text-muted-foreground">
              Fixed to the key wired into the code — can&apos;t be changed here.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trg-description-edit">Description</Label>
            <Input
              id="trg-description-edit"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trg-channel-edit">Delivery channel</Label>
            <Select value={channel} onValueChange={(next: NotificationTrigger['channel']) => setChannel(next)}>
              <SelectTrigger id="trg-channel-edit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="email">{CHANNEL_LABEL.email}</SelectItem>
                <SelectItem value="inapp">{CHANNEL_LABEL.inapp}</SelectItem>
                <SelectItem value="both">{CHANNEL_LABEL.both}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">Target roles</span>
            <MultiSelect
              options={roleOptions}
              selected={roleIds}
              onChange={setRoleIds}
              placeholder="No roles selected"
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canSave}
            onClick={() => onSave({ description: trimmedDescription, channel, roleIds })}
          >
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
