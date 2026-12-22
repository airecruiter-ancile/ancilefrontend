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
import type { NotificationTrigger } from '@/types/domain';

import { EVENT_VARIABLES } from './eventVariables';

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
  inAppTitleTemplate?: string;
  inAppDetailTemplate?: string;
  emailSubjectTemplate?: string;
  emailBodyTemplate?: string;
}

interface AddTriggerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: NewTriggerInput) => void | Promise<void>;
  saving?: boolean;
}

/**
 * Creates a new trigger ROW — channel/enabled/target-role/content config
 * for an eventKey. For an eventKey some call site in business logic already
 * uses (e.g. "subscription.resumed" in subscription.service.ts), this
 * starts firing for real — in-app and/or email, per the configured channel
 * — the moment it's created. A brand-new, not-yet-wired eventKey (no
 * matching `notificationLog.record({ eventKey })` call anywhere) stays
 * dormant until a developer separately adds one. The banner below says this
 * plainly so creating a trigger for an unfamiliar key isn't mistaken for
 * something that's guaranteed to do nothing.
 */
export function AddTriggerDialog({ open, onOpenChange, onSave, saving }: AddTriggerDialogProps) {
  const rolesQ = useGetRolesDropdownQuery();
  const [eventKey, setEventKey] = useState('');
  const [description, setDescription] = useState('');
  const [channel, setChannel] = useState<NotificationTrigger['channel']>('email');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [inAppTitleTemplate, setInAppTitleTemplate] = useState('');
  const [inAppDetailTemplate, setInAppDetailTemplate] = useState('');
  const [emailSubjectTemplate, setEmailSubjectTemplate] = useState('');
  const [emailBodyTemplate, setEmailBodyTemplate] = useState('');

  const roleOptions = (rolesQ.data ?? []).map((r) => ({ id: r.id, label: r.name }));

  const trimmedKey = eventKey.trim();
  const trimmedDescription = description.trim();
  const isEventKeyValid = EVENT_KEY_PATTERN.test(trimmedKey);
  const canSave = isEventKeyValid && trimmedDescription.length > 0 && !saving;
  const availableVariables = EVENT_VARIABLES[trimmedKey] ?? [];

  const reset = () => {
    setEventKey('');
    setDescription('');
    setChannel('email');
    setRoleIds([]);
    setInAppTitleTemplate('');
    setInAppDetailTemplate('');
    setEmailSubjectTemplate('');
    setEmailBodyTemplate('');
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex h-[calc(var(--vh)*90)] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>Add notification trigger</DialogTitle>
          <DialogDescription>
            Register a new event as configurable — delivery channel, enabled state, and target
            roles.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-1 pr-1">
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            If the event key below already matches one wired into the code, this trigger starts
            firing for real as soon as you save — in-app and/or email, per the channel chosen below.
            A brand-new key with no matching code yet stays dormant until a developer adds one.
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
                    <Label htmlFor="trg-inapp-title">In-app title template</Label>
                    <Input
                      id="trg-inapp-title"
                      placeholder="e.g. {{clientName}} upgraded to {{planName}}"
                      value={inAppTitleTemplate}
                      onChange={(e) => setInAppTitleTemplate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="trg-inapp-detail">In-app detail template</Label>
                    <Textarea
                      id="trg-inapp-detail"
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
                    <Label htmlFor="trg-email-subject">Email subject template</Label>
                    <Input
                      id="trg-email-subject"
                      placeholder="e.g. Action needed: {{clientName}}"
                      value={emailSubjectTemplate}
                      onChange={(e) => setEmailSubjectTemplate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="trg-email-body">Email body template</Label>
                    <Textarea
                      id="trg-email-body"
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
                eventKey: trimmedKey,
                description: trimmedDescription,
                channel,
                roleIds,
                ...(inAppTitleTemplate.trim() && { inAppTitleTemplate: inAppTitleTemplate.trim() }),
                ...(inAppDetailTemplate.trim() && { inAppDetailTemplate: inAppDetailTemplate.trim() }),
                ...(emailSubjectTemplate.trim() && { emailSubjectTemplate: emailSubjectTemplate.trim() }),
                ...(emailBodyTemplate.trim() && { emailBodyTemplate: emailBodyTemplate.trim() }),
              })
            }
          >
            {saving ? 'Creating…' : 'Create trigger'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
