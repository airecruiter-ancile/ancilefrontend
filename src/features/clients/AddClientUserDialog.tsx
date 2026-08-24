import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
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
import { useAddClientUserMutation, useGetClientsQuery } from '@/features/clients/api';
import { toastPushed } from '@/features/ui/toastSlice';

const schema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  clientId: z.string().min(1, 'Customer is required'),
});

type Values = z.infer<typeof schema>;

interface AddClientUserDialogProps {
  defaultClientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddClientUserDialog({
  defaultClientId,
  open,
  onOpenChange,
}: AddClientUserDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const { data: allClients = [] } = useGetClientsQuery();
  const [addClientUser, { isLoading }] = useAddClientUserMutation();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: '',
      email: '',
      clientId: defaultClientId,
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({ fullName: '', email: '', clientId: defaultClientId });
  }, [open, defaultClientId, reset]);

  const onSubmit = async (values: Values) => {
    try {
      await addClientUser({
        clientId: values.clientId,
        fullName: values.fullName,
        email: values.email,
        actor: session?.displayName ?? 'BM Admin',
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `${values.fullName} invited — invitation email sent.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not create user.' }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Client User</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">

          {/* Info banner */}
          <div className="flex items-start gap-3 rounded-md bg-blue-50 border border-blue-200 px-4 py-3 text-[13px] text-blue-700">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-500" aria-hidden />
            <span>
              The user will receive an email invitation to activate their Funnel
              account. Their record will be pushed to Funnel automatically.
            </span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="acu-full-name">
              Full Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="acu-full-name"
              placeholder="User's full name"
              {...register('fullName')}
            />
            {errors.fullName && (
              <p className="text-xs text-destructive">{errors.fullName.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="acu-email">
              Email Address <span className="text-destructive">*</span>
            </Label>
            <Input
              id="acu-email"
              type="email"
              placeholder="user@company.com"
              {...register('email')}
            />
            {errors.email && (
              <p className="text-xs text-destructive">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="acu-client">
              Customer <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="clientId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="acu-client">
                    <SelectValue placeholder="Select customer…" />
                  </SelectTrigger>
                  <SelectContent>
                    {allClients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.clientId && (
              <p className="text-xs text-destructive">{errors.clientId.message}</p>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Sending…' : 'Create User & Send Invite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
