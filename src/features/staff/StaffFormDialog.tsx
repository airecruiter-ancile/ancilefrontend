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
import { useGetRolesQuery } from '@/features/roles/api';
import { useUpsertStaffMutation } from '@/features/staff/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { StaffDepartment, StaffStatus, StaffUser } from '@/types/domain';

const DEPARTMENTS: StaffDepartment[] = [
  'Sales',
  'Finance',
  'Operations',
  'Product',
  'IT',
  'HR',
];

const STATUSES: StaffStatus[] = ['active', 'suspended', 'pending'];

// No domain restriction on email (staff-admin.spec.md AC3_REV1) — any
// structurally valid address is accepted. Legitimacy is gated by Azure AD
// pre-provisioning + first SSO login, not an email string's domain.
export const schema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  department: z.enum(['Sales', 'Finance', 'Operations', 'Product', 'IT', 'HR']),
  roles: z.array(z.string()).min(1, 'Assign at least one role'),
  status: z.enum(['active', 'suspended', 'pending']),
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
  const rolesQ = useGetRolesQuery();
  const [upsertStaff, { isLoading }] = useUpsertStaffMutation();

  const isEdit = Boolean(staff);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: '',
      email: '',
      department: 'Sales',
      roles: [],
      status: 'active',
    },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = form;
  const selectedRoles = watch('roles');

  useEffect(() => {
    if (!open) return;
    if (staff) {
      reset({
        fullName: staff.fullName,
        email: staff.email,
        department: staff.department,
        roles: staff.roles,
        status: staff.status,
      });
    } else {
      reset({
        fullName: '',
        email: '',
        department: 'Sales',
        roles: [],
        status: 'active',
      });
    }
  }, [open, staff, reset]);

  const toggleRole = (roleName: string, next: boolean) => {
    const current = new Set(selectedRoles);
    if (next) current.add(roleName);
    else current.delete(roleName);
    setValue('roles', Array.from(current), { shouldValidate: true });
  };

  const onSubmit = async (values: Values) => {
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
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not save staff member.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? 'Edit staff member' : 'Add staff member'}
          </DialogTitle>
          <DialogDescription>
            Staff sign in via Microsoft SSO. Their BM record must exist before
            the first login is permitted.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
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
                placeholder="name@ancile.com"
                {...register('email')}
              />
              {errors.email ? (
                <p className="text-xs font-medium text-destructive">
                  {errors.email.message}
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
                  <Select value={field.value} onValueChange={field.onChange}>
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
            </div>
          </div>

          <div className="space-y-2">
            <Label>Assigned roles</Label>
            <div className="rounded-md border p-3">
              {rolesQ.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading roles…</p>
              ) : (
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(rolesQ.data ?? []).map((r) => (
                    <li key={r.id} className="flex items-center gap-2">
                      <input
                        id={`role-${r.id}`}
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={selectedRoles.includes(r.name)}
                        onChange={(e) => toggleRole(r.name, e.target.checked)}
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

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Saving…' : isEdit ? 'Save changes' : 'Add staff'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
