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
import { selectSession } from '@/features/auth/authSlice';
import { useAddClientUserMutation, useGetClientsQuery } from '@/features/clients/api';
import { toastPushed } from '@/features/ui/toastSlice';

// 2026-09-09 (client-user-multi-client): one person can now be mapped to
// several clients — clientIds is a real multi-select, not a single pick.
const schema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  clientIds: z.array(z.string()).min(1, 'Select at least one customer'),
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
      clientIds: defaultClientId ? [defaultClientId] : [],
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({ fullName: '', email: '', clientIds: defaultClientId ? [defaultClientId] : [] });
  }, [open, defaultClientId, reset]);

  // One clientId per call (createOneClientUser's own find-or-create-by-email
  // reuses the same person across calls) — sequential, not Promise.all, so a
  // concurrent upsert race on the very first (person-creating) call can't
  // happen when the same email is selected for several clients at once.
  const onSubmit = async (values: Values) => {
    try {
      for (const clientId of values.clientIds) {
        await addClientUser({
          clientId,
          fullName: values.fullName,
          email: values.email,
          actor: session?.displayName ?? 'BM Admin',
        }).unwrap();
      }
      dispatch(
        toastPushed({
          variant: 'success',
          message:
            values.clientIds.length > 1
              ? `${values.fullName} invited to ${values.clientIds.length} clients — invitation email sent.`
              : `${values.fullName} invited — invitation email sent.`,
        }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not create user for one or more selected clients.' }),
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
            <Label>
              Customers <span className="text-destructive">*</span>
            </Label>
            <p className="text-xs text-muted-foreground">
              This person will be mapped to every customer checked below — one login, several clients.
            </p>
            <Controller
              name="clientIds"
              control={control}
              render={({ field }) => (
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border px-3 py-2">
                  {allClients.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No customers available.</p>
                  ) : (
                    allClients.map((c) => {
                      const checked = field.value.includes(c.id);
                      return (
                        <label key={c.id} className="flex items-center gap-2 py-1 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-gray-300"
                            checked={checked}
                            onChange={(e) => {
                              field.onChange(
                                e.target.checked
                                  ? [...field.value, c.id]
                                  : field.value.filter((id: string) => id !== c.id),
                              );
                            }}
                          />
                          {c.name}
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            />
            {errors.clientIds && (
              <p className="text-xs text-destructive">{errors.clientIds.message}</p>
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
