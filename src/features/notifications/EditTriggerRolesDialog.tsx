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
import { Label } from '@/components/ui/label';
import { MultiSelect } from '@/components/ui/multi-select';
import { useGetRolesDropdownQuery } from '@/features/roles/api';
import type { NotificationTrigger } from '@/types/domain';

interface EditTriggerRolesDialogProps {
  trigger: NotificationTrigger;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (roleIds: string[]) => void | Promise<void>;
  saving?: boolean;
}

export function EditTriggerRolesDialog({
  trigger,
  open,
  onOpenChange,
  onSave,
  saving,
}: EditTriggerRolesDialogProps) {
  const rolesQ = useGetRolesDropdownQuery();
  // The parent renders this with `key={trigger.id}`, so React remounts a
  // fresh instance (and re-runs this initializer) whenever a different
  // trigger row is opened — no manual re-sync effect needed.
  const [roleIds, setRoleIds] = useState<string[]>(trigger.roleIds);

  // Real Role UUID as the option key (roles are user-renameable, so the
  // real backend link is by id, not name — see notification-triggers.spec.md).
  const roleOptions = (rolesQ.data ?? []).map((r) => ({ id: r.id, label: r.name }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Notification Settings</DialogTitle>
          <DialogDescription>
            Update the user roles for which notifications need to be triggered.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label className="flex items-center gap-2 text-sm font-medium">
            {trigger.description}
          </Label>
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">Target Roles</span>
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
          <Button type="button" disabled={saving} onClick={() => onSave(roleIds)}>
            {saving ? 'Updating…' : 'Update'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
