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
import { useCreateFormTemplateMutation, useDeleteFieldMutation } from '@/features/formBuilder/api';
import { useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { FormTemplate } from '@/types/domain';

const schema = z.object({
  name: z.string().min(3, 'Form name is required'),
  productFrontendId: z.string().min(1, 'Please select a product'),
});
type Values = z.infer<typeof schema>;

interface NewFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (form: FormTemplate) => void;
}

export function NewFormDialog({
  open,
  onOpenChange,
  onCreated,
}: NewFormDialogProps) {
  const dispatch = useAppDispatch();
  const productsQ = useGetProductsQuery();
  const [createForm, { isLoading }] = useCreateFormTemplateMutation();
  const [deleteField] = useDeleteFieldMutation();

  const products = productsQ.data ?? [];
  const defaultProductId = products[0]?.id ?? '';

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', productFrontendId: defaultProductId },
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;

  useEffect(() => {
    if (!open) reset({ name: '', productFrontendId: defaultProductId });
  }, [open, reset, defaultProductId]);

  const onSubmit = async (values: Values) => {
    const product = products.find((p) => p.id === values.productFrontendId);
    if (!product) return;

    try {
      const created = await createForm({
        name: values.name,
        productId: product.backendId,
      }).unwrap();

      // Best-effort: strip any fields the backend pre-seeded.
      // FormBuilderPage enforces an empty canvas regardless via newFormId override.
      if (created.fields.length > 0) {
        try {
          await Promise.all(
            created.fields.map((f) =>
              deleteField({ formId: created.id, fieldId: f.id }).unwrap(),
            ),
          );
        } catch {
          // Ignore — the empty-canvas guarantee is handled on the page level.
        }
      }

      dispatch(
        toastPushed({
          variant: 'success',
          message: `Form "${created.name}" created — add fields in the editor.`,
        }),
      );
      onCreated?.({ ...created, fields: [] });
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
      <DialogContent className="sm:max-w-lg">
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
              name="productFrontendId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="form-product">
                    <SelectValue placeholder="Select a product" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.productFrontendId ? (
              <p className="text-xs font-medium text-destructive">
                {errors.productFrontendId.message}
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
            <Button type="submit" disabled={isLoading || products.length === 0}>
              {isLoading ? 'Creating…' : 'Create form'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
