import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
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
import { useAddAzureAdTenantMutation } from '@/features/settings/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { displayNameSchema } from '@/lib/validation';

const schema = z.object({
  name: displayNameSchema('Display name is required', 2),
  tenantId: z
    .string()
    .regex(
      /^[0-9a-f-]{8,}$/i,
      'Enter a valid Azure tenant ID (UUID)',
    ),
  domain: z.string().min(3, 'Domain is required'),
});
type Values = z.infer<typeof schema>;

interface AddTenantDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddTenantDialog({ open, onOpenChange }: AddTenantDialogProps) {
  const dispatch = useAppDispatch();
  const [addTenant, { isLoading }] = useAddAzureAdTenantMutation();

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', tenantId: '', domain: '' },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ name: '', tenantId: '', domain: '' });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    try {
      await addTenant(values).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Azure AD tenant "${values.name}" registered.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not register the tenant.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Register Azure AD tenant</DialogTitle>
          <DialogDescription>
            Adds a new Microsoft Entra ID tenant to the SSO allow-list. Users in
            the tenant can sign in after their staff record is created.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="tenant-name">Display name</Label>
            <Input
              id="tenant-name"
              placeholder="e.g. Ancile Contractors"
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tenant-id">Azure tenant ID</Label>
            <Input
              id="tenant-id"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              {...register('tenantId')}
            />
            {errors.tenantId ? (
              <p className="text-xs font-medium text-destructive">
                {errors.tenantId.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tenant-domain">Primary domain</Label>
            <Input
              id="tenant-domain"
              placeholder="e.g. contractors.ancile.com"
              {...register('domain')}
            />
            {errors.domain ? (
              <p className="text-xs font-medium text-destructive">
                {errors.domain.message}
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
              {isLoading ? 'Registering…' : 'Register tenant'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
