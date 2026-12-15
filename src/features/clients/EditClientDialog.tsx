import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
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
import {
  useGetCompaniesDropdownQuery,
  useUpdateDirectoryClientMutation,
} from '@/features/clients/directoryApi';
import { toastPushed } from '@/features/ui/toastSlice';
import { isDuplicateConflict, parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { displayNameSchema } from '@/lib/validation';
import type { DirectoryClientRow } from '@/types/domain';

const schema = z.object({
  clientName: displayNameSchema('Client name is required'),
  companyId: z.string().min(1, 'Company is required'),
  status: z.enum(['active', 'inactive']),
});

type Values = z.infer<typeof schema>;

interface EditClientDialogProps {
  /** null while closed — the dialog renders nothing until a row is picked. */
  client: DirectoryClientRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Clients directory's own Edit dialog — rename a client and/or move it to a
 * different company. Distinct from the unrelated Customer/onboarding
 * "Client" entity — see directoryApi.ts's own top comment on the naming
 * collision between the two domains.
 */
export function EditClientDialog({ client, open, onOpenChange }: EditClientDialogProps) {
  const dispatch = useAppDispatch();
  const { data: companies = [] } = useGetCompaniesDropdownQuery();
  const [updateClient, { isLoading }] = useUpdateDirectoryClientMutation();

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    watch,
    formState: { errors, defaultValues },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { clientName: '', companyId: '', status: 'active' },
  });

  useEffect(() => {
    if (!open || !client) return;
    const currentCompany = companies.find((c) => c.companyId === client.companyId);
    reset({ clientName: client.clientName, companyId: currentCompany?.id ?? '', status: client.status });
  }, [open, client, companies, reset]);

  const unchanged = !hasChanges(defaultValues, watch());

  if (!client) return null;

  const onSubmit = async (values: Values) => {
    try {
      await updateClient({
        id: client.id,
        clientName: values.clientName,
        companyId: values.companyId,
        status: values.status,
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: `${values.clientName} updated.` }));
      onOpenChange(false);
    } catch (err) {
      const apiError = parseApiError(err, 'Could not save changes.');
      if (isDuplicateConflict(apiError)) {
        dispatch(toastPushed({ variant: 'destructive', message: apiError.message }));
        if (apiError.field === 'clientName') {
          setError('clientName', { type: 'server' });
        }
        return;
      }
      dispatch(toastPushed({ variant: 'destructive', message: apiError.message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Client</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="ec-client-name">
              Client Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="ec-client-name"
              aria-invalid={!!errors.clientName}
              {...register('clientName')}
            />
            {errors.clientName && (
              <p className="text-xs text-destructive">{errors.clientName.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ec-company">
              Company <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="companyId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="ec-company" aria-invalid={!!errors.companyId}>
                    <SelectValue placeholder="Select a company…" />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((co) => (
                      <SelectItem key={co.id} value={co.id}>
                        {co.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.companyId && (
              <p className="text-xs text-destructive">{errors.companyId.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ec-status">
              Status <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="ec-status" aria-invalid={!!errors.status}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            {errors.status && (
              <p className="text-xs text-destructive">{errors.status.message}</p>
            )}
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
              {isLoading ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
