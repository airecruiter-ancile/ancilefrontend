import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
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
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { useCreateRoleMutation } from '@/features/roles/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { displayNameSchema } from '@/lib/validation';

const schema = z.object({
  name: displayNameSchema('Role name is required', 2),
  description: z.string().min(4, 'Add a short description'),
});
type Values = z.infer<typeof schema>;

interface CreateRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (roleId: string) => void;
}

export function CreateRoleDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateRoleDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [createRole, { isLoading }] = useCreateRoleMutation();

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '' },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ name: '', description: '' });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    try {
      const created = await createRole({
        ...values,
        actor: session?.displayName ?? 'Unknown user',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Role "${created.name}" created — configure permissions in the editor.`,
        }),
      );
      onCreated?.(created.id);
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not create role.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create custom role</DialogTitle>
          <DialogDescription>
            Custom roles start with no permissions. Configure them in the Role
            Editor after creation.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="role-name">Role name</Label>
            <Input
              id="role-name"
              placeholder="e.g. Regional Finance Manager"
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role-desc">Description</Label>
            <Textarea
              id="role-desc"
              rows={3}
              placeholder="Who this role is for and what it can do"
              {...register('description')}
            />
            {errors.description ? (
              <p className="text-xs font-medium text-destructive">
                {errors.description.message}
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
              {isLoading ? 'Creating…' : 'Create role'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
