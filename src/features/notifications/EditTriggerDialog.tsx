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
import { Textarea } from '@/components/ui/textarea';
import { useGetRolesDropdownQuery } from '@/features/roles/api';
import { hasChanges } from '@/lib/formChanges';
import type { NotificationTrigger } from '@/types/domain';

import { EVENT_VARIABLES } from './eventVariables';

const CHANNEL_LABEL: Record<NotificationTrigger['channel'], string> = {
  email: 'Email',
  inapp: 'Internal',
  both: 'Both',
};

export interface EditTriggerInput {
  description: string;
  channel: NotificationTrigger['channel'];
  roleIds: string[];
  inAppTitleTemplate: string;
  inAppDetailTemplate: string;
  emailSubjectTemplate: string;
  emailBodyTemplate: string;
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
  const [inAppTitleTemplate, setInAppTitleTemplate] = useState(trigger.inAppTitleTemplate ?? '');
  const [inAppDetailTemplate, setInAppDetailTemplate] = useState(trigger.inAppDetailTemplate ?? '');
  const [emailSubjectTemplate, setEmailSubjectTemplate] = useState(trigger.emailSubjectTemplate ?? '');
  const [emailBodyTemplate, setEmailBodyTemplate] = useState(trigger.emailBodyTemplate ?? '');

  const roleOptions = (rolesQ.data ?? []).map((r) => ({ id: r.id, label: r.name }));

  const trimmedDescription = description.trim();
  const changed = hasChanges(
    {
      description: trigger.description,
      channel: trigger.channel,
      roleIds: trigger.roleIds,
      inAppTitleTemplate: trigger.inAppTitleTemplate,
      inAppDetailTemplate: trigger.inAppDetailTemplate,
      emailSubjectTemplate: trigger.emailSubjectTemplate,
      emailBodyTemplate: trigger.emailBodyTemplate,
    },
    {
      description,
      channel,
      roleIds,
      inAppTitleTemplate,
      inAppDetailTemplate,
      emailSubjectTemplate,
      emailBodyTemplate,
    },
  );
  const canSave = trimmedDescription.length > 0 && changed && !saving;
  const availableVariables = EVENT_VARIABLES[trigger.event] ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[calc(var(--vh)*90)] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>Edit notification trigger</DialogTitle>
          <DialogDescription>
            Update the description, delivery channel, and target roles for this event.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-1 pr-1">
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

          <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Content (optional)
              </span>
              {availableVariables.length > 0 && (
                <span className="text-right text-[11px] text-muted-foreground">
                  Available: {availableVariables.map((v) => `{{${v}}}`).join(', ')}
                </span>
              )}
            </div>
            {(channel === 'inapp' || channel === 'both') && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="trg-inapp-title-edit">In-app title template</Label>
                  <Input
                    id="trg-inapp-title-edit"
                    placeholder="e.g. {{clientName}} upgraded to {{planName}}"
                    value={inAppTitleTemplate}
                    onChange={(e) => setInAppTitleTemplate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trg-inapp-detail-edit">In-app detail template</Label>
                  <Textarea
                    id="trg-inapp-detail-edit"
                    rows={2}
                    placeholder="e.g. {{clientName}} · {{planName}}"
                    value={inAppDetailTemplate}
                    onChange={(e) => setInAppDetailTemplate(e.target.value)}
                  />
                </div>
              </>
            )}
            {(channel === 'email' || channel === 'both') && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="trg-email-subject-edit">Email subject template</Label>
                  <Input
                    id="trg-email-subject-edit"
                    placeholder="e.g. Action needed: {{clientName}}"
                    value={emailSubjectTemplate}
                    onChange={(e) => setEmailSubjectTemplate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="trg-email-body-edit">Email body template</Label>
                  <Textarea
                    id="trg-email-body-edit"
                    rows={3}
                    placeholder="e.g. {{clientName}}'s subscription to {{planName}} was updated."
                    value={emailBodyTemplate}
                    onChange={(e) => setEmailBodyTemplate(e.target.value)}
                  />
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Leave blank to use the system&apos;s own default wording for this event.
            </p>
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t pt-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canSave}
            onClick={() =>
              onSave({
                description: trimmedDescription,
                channel,
                roleIds,
                inAppTitleTemplate: inAppTitleTemplate.trim(),
                inAppDetailTemplate: inAppDetailTemplate.trim(),
                emailSubjectTemplate: emailSubjectTemplate.trim(),
                emailBodyTemplate: emailBodyTemplate.trim(),
              })
            }
          >
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
