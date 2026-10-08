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

const EVENT_KEY_PATTERN = /^[a-z0-9]+(\.[a-z0-9_]+)+$/;

const CHANNEL_LABEL: Record<NotificationTrigger['channel'], string> = {
  email: 'Email',
  inapp: 'Internal',
  both: 'Both',
};

export interface NewTriggerInput {
  eventKey: string;
  description: string;
  channel: NotificationTrigger['channel'];
  roleIds: string[];
}

interface AddTriggerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: NewTriggerInput) => void | Promise<void>;
  saving?: boolean;
}

/**
 * Creates a new trigger ROW only — channel/enabled/target-role config for an
 * eventKey. It can never make the system actually send that notification:
 * every other trigger's eventKey is a literal string hardcoded at one
 * `notificationLog.record({ eventKey })` call site somewhere in business
 * logic (e.g. subscription.service.ts). A key typed here has no such call
 * site yet, so the row stays inert — visible and configurable, but never
 * firing — until a developer wires a matching record() call using this same
 * key. The banner below says this plainly so creating one here isn't
 * mistaken for turning on a new kind of notification by itself.
 */
export function AddTriggerDialog({ open, onOpenChange, onSave, saving }: AddTriggerDialogProps) {
  const rolesQ = useGetRolesDropdownQuery();
  const [eventKey, setEventKey] = useState('');
  const [description, setDescription] = useState('');
  const [channel, setChannel] = useState<NotificationTrigger['channel']>('email');
  const [roleIds, setRoleIds] = useState<string[]>([]);

  const roleOptions = (rolesQ.data ?? []).map((r) => ({ id: r.id, label: r.name }));

  const trimmedKey = eventKey.trim();
  const trimmedDescription = description.trim();
  const isEventKeyValid = EVENT_KEY_PATTERN.test(trimmedKey);
  const canSave = isEventKeyValid && trimmedDescription.length > 0 && !saving;

  const reset = () => {
    setEventKey('');
    setDescription('');
    setChannel('email');
    setRoleIds([]);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add notification trigger</DialogTitle>
          <DialogDescription>
            Register a new event as configurable — delivery channel, enabled state, and target
            roles.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          This only creates a configurable row. The event itself only fires once a developer wires
          a matching call in the code using the same event key below — until then this trigger
          stays inert (no notification will ever be sent for it).
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="trg-event-key">Event key</Label>
            <Input
              id="trg-event-key"
              placeholder="e.g. invoice.overdue"
              value={eventKey}
              onChange={(e) => setEventKey(e.target.value)}
            />
            {eventKey.length > 0 && !isEventKeyValid ? (
              <p className="text-xs font-medium text-destructive">
                Lowercase, dot-separated (e.g. "invoice.overdue").
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Must exactly match the key a developer uses in code.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trg-description">Description</Label>
            <Input
              id="trg-description"
              placeholder="e.g. Invoice overdue"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="trg-channel">Delivery channel</Label>
            <Select value={channel} onValueChange={(next: NotificationTrigger['channel']) => setChannel(next)}>
              <SelectTrigger id="trg-channel">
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
            onClick={() => onSave({ eventKey: trimmedKey, description: trimmedDescription, channel, roleIds })}
          >
            {saving ? 'Creating…' : 'Create trigger'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
