import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateFormTemplateMutation } from '@/features/formBuilder/api';
import { useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { ProductId } from '@/types/domain';

const schema = z.object({
  name: z.string().min(3, 'Form name is required'),
  productId: z.enum(['manual-recruitment', 'ai-recruitment', 'video-interview']),
});
type Values = z.infer<typeof schema>;

interface NewFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (formId: string) => void;
}

export function NewFormDialog({
  open,
  onOpenChange,
  onCreated,
}: NewFormDialogProps) {
  const dispatch = useAppDispatch();
  const productsQ = useGetProductsQuery();
  const [createForm, { isLoading }] = useCreateFormTemplateMutation();

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', productId: 'ai-recruitment' },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ name: '', productId: 'ai-recruitment' });
  }, [open, reset]);

  const onSubmit = async (values: Values) => {
    const productName =
      (productsQ.data ?? []).find((p) => p.id === values.productId)?.name ??
      values.productId;
    try {
      const created = await createForm({
        name: values.name,
        productId: values.productId as ProductId,
        productName,
      }).unwrap();
      dispatch(
        toastPushed({
          variant: 'success',
          message: `Form "${created.name}" created — add fields in the editor.`,
        }),
      );
      onCreated?.(created.id);
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: 'Could not create form template.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New form template</DialogTitle>
          <DialogDescription>
            Templates are drafts until you publish them. Once published, they
            replace the previous version for the associated product.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="form-name">Form name</Label>
            <Input
              id="form-name"
              placeholder="e.g. AI Recruitment Onboarding v2"
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="form-product">Associated product</Label>
            <Controller
              name="productId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v as ProductId)}
                >
                  <SelectTrigger id="form-product">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(productsQ.data ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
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
              {isLoading ? 'Creating…' : 'Create form'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
