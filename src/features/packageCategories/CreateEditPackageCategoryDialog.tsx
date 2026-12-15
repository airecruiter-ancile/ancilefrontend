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
import { Switch } from '@/components/ui/switch';
import {
  useCreatePackageCategoryMutation,
  useUpdatePackageCategoryMutation,
} from '@/features/packageCategories/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { hasChanges } from '@/lib/formChanges';
import { displayNameSchema } from '@/lib/validation';
import type { PackageCategory } from '@/types/domain';

const schema = z.object({
  name: displayNameSchema('Category name is required'),
  code: z.string().min(1, 'Category code is required'),
  isPrimary: z.boolean().default(true),
  isActive: z.boolean().default(true),
});
type Values = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: PackageCategory;
}

export function CreateEditPackageCategoryDialog({ open, onOpenChange, category }: Props) {
  const dispatch = useAppDispatch();
  const [createCategory, { isLoading: isCreating }] = useCreatePackageCategoryMutation();
  const [updateCategory, { isLoading: isUpdating }] = useUpdatePackageCategoryMutation();
  const isLoading = isCreating || isUpdating;
  const isEdit = !!category;

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, defaultValues },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', code: '', isPrimary: true, isActive: true },
  });

  useEffect(() => {
    if (open) {
      reset(
        category
          ? {
              name: category.name,
              code: category.code,
              isPrimary: category.isPrimary,
              isActive: category.isActive,
            }
          : { name: '', code: '', isPrimary: true, isActive: true },
      );
    }
  }, [open, category, reset]);

  const unchanged = isEdit && !hasChanges(defaultValues, watch());

  const onSubmit = async (values: Values) => {
    try {
      if (isEdit) {
        await updateCategory({
          id: category.id,
          name: values.name,
          code: values.code,
          isPrimary: values.isPrimary,
          isActive: values.isActive,
        }).unwrap();
        dispatch(
          toastPushed({ variant: 'success', message: `Package category "${values.name}" updated.` }),
        );
      } else {
        await createCategory({
          name: values.name,
          code: values.code,
          isPrimary: values.isPrimary,
          isActive: true,
        }).unwrap();
        dispatch(
          toastPushed({ variant: 'success', message: `Package category "${values.name}" created.` }),
        );
      }
      onOpenChange(false);
    } catch (err) {
      const { message } = parseApiError(
        err,
        isEdit ? 'Could not update package category.' : 'Could not create package category.',
      );
      dispatch(toastPushed({ variant: 'destructive', message }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Package Category' : 'Create Package Category'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pkg-cat-name">
              Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="pkg-cat-name"
              placeholder="e.g. Standard Package"
              autoComplete="off"
              {...register('name')}
            />
            {errors.name && (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pkg-cat-code">
              Code <span className="text-destructive">*</span>
            </Label>
            <Input
              id="pkg-cat-code"
              placeholder="e.g. STANDARD"
              autoComplete="off"
              {...register('code')}
            />
            {errors.code && (
              <p className="text-xs font-medium text-destructive">{errors.code.message}</p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="pkg-cat-primary">Main Package</Label>
              <p className="text-xs text-muted-foreground">
                Marks this as a Main Package category (vs. an Add-on Package category).
              </p>
            </div>
            <Controller
              name="isPrimary"
              control={control}
              render={({ field }) => (
                <Switch
                  id="pkg-cat-primary"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </div>

          {/* A new category is always created Active; it can only be made
              inactive when editing. */}
          {isEdit ? (
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label htmlFor="pkg-cat-active">Active</Label>
                <p className="text-xs text-muted-foreground">
                  Inactive categories are hidden from picker dropdowns.
                </p>
              </div>
              <Controller
                name="isActive"
                control={control}
                render={({ field }) => (
                  <Switch id="pkg-cat-active" checked={field.value} onCheckedChange={field.onChange} />
                )}
              />
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || unchanged}>
              {isLoading ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
