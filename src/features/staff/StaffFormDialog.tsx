import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { selectSession } from '@/features/auth/authSlice';
import { useGetDirectoryClientsDropdownQuery } from '@/features/clients/directoryApi';
import { useGetRolesDropdownQuery } from '@/features/roles/api';
import { useUpsertStaffMutation } from '@/features/staff/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { isFieldValidationError, parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { displayNameSchema } from '@/lib/validation';
import type { StaffDepartment, StaffStatus, StaffUser } from '@/types/domain';

const STAFF_EMAIL_DOMAIN = 'ancile.services';

const DEPARTMENTS: StaffDepartment[] = [
  'Sales',
  'Finance',
  'Operations',
  'Product',
  'IT',
  'HR',
];

const STATUSES: StaffStatus[] = ['active', 'suspended'];

// Domain restriction (staff-admin.spec.md AC3_REV4): a new or changed work
// email must be @ancile.services, no exceptions. Checked in onSubmit (not in
// this schema — an older account outside the domain must still be editable
// while its email is left as is) and again by the backend, whose 400 maps
// onto this field through isFieldValidationError/setError('email', …).
export const schema = z.object({
  fullName: displayNameSchema('Full name is required', 2),
  email: z.string().email('Enter a valid email address'),
  department: z.enum(['Sales', 'Finance', 'Operations', 'Product', 'IT', 'HR']),
  // A staff member holds exactly one role (the backend rejects more than one).
  roles: z
    .array(z.string())
    .min(1, 'Assign a role')
    .max(1, 'A staff member can have only one role — choose one'),
  status: z.enum(['active', 'suspended']),
  // No .min(1) — empty is valid and means "sees every client" (unscoped).
  assignedClientIds: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

interface StaffFormDialogProps {
  staff: StaffUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function StaffFormDialog({
  staff,
  open,
  onOpenChange,
}: StaffFormDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const rolesQ = useGetRolesDropdownQuery();
  const clientsQ = useGetDirectoryClientsDropdownQuery();
  const [upsertStaff, { isLoading }] = useUpsertStaffMutation();

  const isEdit = Boolean(staff);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onBlur',
    defaultValues: {
      fullName: '',
      email: '',
      department: 'Sales',
      roles: [],
      status: 'active',
      assignedClientIds: [],
    },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors, defaultValues },
  } = form;
  const selectedRoles = watch('roles');
  const selectedClientIds = watch('assignedClientIds');
  // Edit only: Save stays disabled until something differs from what the
  // dialog opened with (save-unchanged-disabled.spec.md).
  const unchanged = isEdit && !hasChanges(defaultValues, watch());
  // A Super Admin bypasses RBAC entirely at runtime (see roles/api.ts's
  // fullMatrix doc comment) and is never meaningfully "suspended"/"pending"
  // — the Status control is locked to Active while this role is checked,
  // matching the constraint enforced everywhere else this role appears.
  const isSuperAdmin = selectedRoles.includes('Super Admin');

  useEffect(() => {
    if (isSuperAdmin) setValue('status', 'active', { shouldValidate: true });
  }, [isSuperAdmin, setValue]);

  useEffect(() => {
    if (!open) return;
    if (staff) {
      reset({
        fullName: staff.fullName,
        email: staff.email,
        department: staff.department,
        roles: staff.roles,
        status: staff.status,
        assignedClientIds: staff.assignedClientIds,
      });
    } else {
      reset({
        fullName: '',
        email: '',
        department: 'Sales',
        roles: [],
        status: 'active',
        assignedClientIds: [],
      });
    }
  }, [open, staff, reset]);

  // One role only: picking a role replaces the previous one. A staff member
  // saved earlier with several roles shows none selected until one is picked.
  const selectRole = (roleName: string) => {
    setValue('roles', [roleName], { shouldValidate: true });
  };
  const selectedRole = selectedRoles.length === 1 ? selectedRoles[0] : null;

  const toggleClient = (clientId: string, next: boolean) => {
    const current = new Set(selectedClientIds);
    if (next) current.add(clientId);
    else current.delete(clientId);
    setValue('assignedClientIds', Array.from(current), { shouldValidate: true });
  };

  const onSubmit = async (values: Values) => {
    const email = values.email.trim().toLowerCase();
    const emailChanged = !isEdit || email !== staff?.email.toLowerCase();
    if (emailChanged && !email.endsWith(`@${STAFF_EMAIL_DOMAIN}`)) {
      setError('email', {
        type: 'validate',
        message: `Work email must be an @${STAFF_EMAIL_DOMAIN} address`,
      });
      return;
    }
    try {
      await upsertStaff({
        id: staff?.id,
        actor: session?.displayName ?? 'Unknown user',
        ...values,
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: isEdit
            ? `${values.fullName} updated.`
            : `${values.fullName} added — Azure AD verification pending.`,
        }),
      );
      onOpenChange(false);
    } catch (err) {
      const apiError = parseApiError(err, 'Could not save staff member.');
      if (isFieldValidationError(apiError)) {
        for (const fieldError of apiError.fields ?? []) {
          if (fieldError.field in schema.shape) {
            setError(fieldError.field as keyof Values, {
              type: 'server',
              message: fieldError.message,
            });
          }
        }
      } else if (apiError.status === 409) {
        // Another staff member already has this email — the toast says so;
        // just mark the field (no repeated message under it).
        setError('email', { type: 'server' });
      }
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: apiError.message,
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Header and footer stay put; only the fields scroll — so at higher
          browser zoom / small screens the title and buttons never go off-screen. */}
      <DialogContent className="flex flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? 'Edit staff member' : 'Add staff member'}
          </DialogTitle>
          <DialogDescription>
            Staff sign in via Microsoft SSO. Their BM record must exist before
            the first login is permitted.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="staff-name">Full name</Label>
              <Input id="staff-name" {...register('fullName')} />
              {errors.fullName ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.fullName.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-email">Work email (Azure AD)</Label>
              <Input
                id="staff-email"
                type="email"
                placeholder={`name@${STAFF_EMAIL_DOMAIN}`}
                aria-invalid={!!errors.email}
                {...register('email')}
              />
              {errors.email ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.email.message}
                </p>
              ) : isEdit ? (
                // It is also the Microsoft sign-in (matched by email).
                <p className="text-xs text-muted-foreground">
                  Must be an @{STAFF_EMAIL_DOMAIN} address. The staff member signs in with the new
                  address after a change.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-dept">Department</Label>
              <Controller
                name="department"
                control={control}
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="staff-dept">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-status">Status</Label>
              <Controller
                name="status"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isSuperAdmin || !isEdit}
                  >
                    <SelectTrigger id="staff-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {isSuperAdmin ? (
                <p className="text-xs text-muted-foreground">Super Admin is always active.</p>
              ) : !isEdit ? (
                <p className="text-xs text-muted-foreground">New staff start active.</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Assigned role</Label>
            <div className="rounded-md border p-3">
              {rolesQ.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading roles…</p>
              ) : (
                <ul
                  role="radiogroup"
                  aria-label="Assigned role"
                  className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2"
                >
                  {(rolesQ.data ?? []).map((r) => (
                    <li key={r.id} className="flex items-center gap-2">
                      <input
                        id={`role-${r.id}`}
                        type="radio"
                        name="staff-role"
                        className="h-4 w-4 accent-primary"
                        checked={selectedRole === r.name}
                        onChange={() => selectRole(r.name)}
                      />
                      <label
                        htmlFor={`role-${r.id}`}
                        className="text-sm font-normal"
                      >
                        {r.name}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {errors.roles ? (
              <p className="text-xs font-medium text-destructive">
                {errors.roles.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>Assigned Clients</Label>
            <p className="text-xs text-muted-foreground">
              Leave empty for full access to all clients.
            </p>
            <div className="rounded-md border p-3">
              {clientsQ.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading clients…</p>
              ) : (
                <ul className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                  {(clientsQ.data ?? []).map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <input
                        id={`client-${c.id}`}
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={selectedClientIds.includes(c.id)}
                        onChange={(e) => toggleClient(c.id, e.target.checked)}
                      />
                      <label
                        htmlFor={`client-${c.id}`}
                        className="text-sm font-normal"
                      >
                        {c.clientName}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || unchanged}>
              {isLoading ? 'Saving…' : isEdit ? 'Save changes' : 'Add staff'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
