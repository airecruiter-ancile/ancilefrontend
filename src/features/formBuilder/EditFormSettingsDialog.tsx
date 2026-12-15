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
import { useUpdateFormSettingsMutation } from '@/features/formBuilder/api';
import { useGetProductsQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { hasChanges } from '@/lib/formChanges';
import type { FormTemplate } from '@/types/domain';

const schema = z.object({
  name: z.string().min(3, 'Form name is required'),
  productFrontendId: z.string().min(1, 'Please select a product'),
});
type Values = z.infer<typeof schema>;

interface EditFormSettingsDialogProps {
  form: FormTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Renames a template and/or reassigns its product — deliberately separate
 * from the field canvas/Appearance dialog (those edit what's inside the
 * form; this edits the form's own name/product), same split FormBuilderPage
 * draws between "Edit" (opens the canvas) and this settings dialog.
 * Reassigning product clears every field's data-requirement links
 * server-side (FormTemplateService.updateSettings's own doc comment) —
 * no warning needed here since that's a non-destructive, silent cleanup,
 * not a data-loss risk to the fields themselves.
 */
export function EditFormSettingsDialog({ form, open, onOpenChange }: EditFormSettingsDialogProps) {
  const dispatch = useAppDispatch();
  const productsQ = useGetProductsQuery();
  const [updateSettings, { isLoading }] = useUpdateFormSettingsMutation();

  const products = productsQ.data ?? [];

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, defaultValues },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: form?.name ?? '', productFrontendId: form?.productId ?? '' },
  });

  useEffect(() => {
    if (open && form) {
      reset({ name: form.name, productFrontendId: form.productId });
    }
  }, [open, form, reset]);

  const unchanged = !hasChanges(defaultValues, watch());

  if (!form) return null;

  const onSubmit = async (values: Values) => {
    const product = products.find((p) => p.id === values.productFrontendId);
    if (!product) return;

    try {
      await updateSettings({
        formId: form.id,
        ...(values.name !== form.name && { name: values.name }),
        ...(values.productFrontendId !== form.productId && { productId: product.backendId }),
      }).unwrap();
      dispatch(toastPushed({ variant: 'success', message: 'Form settings saved.' }));
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not save form settings.' }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Form settings</DialogTitle>
          <DialogDescription>
            Rename this template or move it to a different product. Changing the product clears
            any fields' links back to the old product's data requirements.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="efs-name">Form name</Label>
            <Input id="efs-name" {...register('name')} />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="efs-product">Associated product</Label>
            <Controller
              name="productFrontendId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="efs-product">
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
            <Button type="submit" disabled={isLoading || products.length === 0 || unchanged}>
              {isLoading ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
