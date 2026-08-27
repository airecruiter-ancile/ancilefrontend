import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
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
import { Textarea } from '@/components/ui/textarea';
import {
  useCreateProductMutation,
  useGetDataRequirementsQuery,
  useGetFeaturesQuery,
  useUpdateProductMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Product } from '@/types/domain';

const schema = z.object({
  name: z.string().min(1, 'Product name is required'),
  description: z.string().default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type Values = z.infer<typeof schema>;

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: Product;
}

export function CreateEditProductDialog({ open, onOpenChange, product }: Props) {
  const dispatch = useAppDispatch();
  const [createProduct, { isLoading: isCreating }] = useCreateProductMutation();
  const [updateProduct, { isLoading: isUpdating }] = useUpdateProductMutation();
  const isLoading = isCreating || isUpdating;
  const isEdit = !!product;

  // Fetch features for this product when editing
  const featuresQ = useGetFeaturesQuery(product?.numericId ?? 0, {
    skip: !isEdit || !open || !product?.numericId,
  });

  const dataReqsQ = useGetDataRequirementsQuery(product?.numericId ?? 0, {
    skip: !isEdit || !open || !product?.numericId,
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '', status: 'ACTIVE' },
  });

  useEffect(() => {
    if (open) {
      reset(
        product
          ? {
              name: product.name,
              description: product.description,
              status: product.status === 'active' ? 'ACTIVE' : 'INACTIVE',
            }
          : { name: '', description: '', status: 'ACTIVE' },
      );
    }
  }, [open, product, reset]);

  const onSubmit = async (values: Values) => {
    try {
      if (isEdit) {
        await updateProduct({
          backendId: product.backendId,
          name: values.name,
          description: values.description,
          status: values.status,
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" updated.` }));
        onOpenChange(false);
      } else {
        const result = await createProduct({
          name: values.name,
          description: values.description,
          status: values.status,
        }).unwrap();
        dispatch(
          toastPushed({
            variant: 'success',
            message: `Product "${result.product.name}" registered. Use the Details icon to view and copy credentials.`,
          }),
        );
        onOpenChange(false);
      }
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: isEdit ? 'Could not update product.' : 'Could not create product.',
        }),
      );
    }
  };

  const features = featuresQ.data ?? [];
  const dataReqs = dataReqsQ.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Product' : 'Register Product'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="prod-name">
              Product Name <span className="text-destructive">*</span>
            </Label>
            <Input id="prod-name" placeholder="e.g. AI Recruiter" {...register('name')} />
            {errors.name && (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            )}
            {!isEdit && (
              <p className="text-xs text-muted-foreground">
                A product code and key will be auto-generated from the name.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-desc">Description</Label>
            <Textarea
              id="prod-desc"
              rows={3}
              placeholder="Brief product description"
              {...register('description')}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-status">Status</Label>
            <select id="prod-status" className={selectClass} {...register('status')}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          {/* Features list — edit mode only, read-only */}
          {isEdit && (
            <div className="space-y-2">
              <Label className="text-muted-foreground">Features</Label>
              {featuresQ.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading…</p>
              ) : features.length === 0 ? (
                <p className="text-xs text-muted-foreground">No features defined for this product.</p>
              ) : (
                <div className="rounded-md border divide-y max-h-[180px] overflow-y-auto">
                  {features.map((f) => (
                    <div key={f.id} className="px-3 py-2">
                      <p className="text-sm font-medium">{f.name}</p>
                      {f.description && (
                        <p className="text-xs text-muted-foreground">{f.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Data Requirements — edit mode only, read-only */}
          {isEdit && (
            <div className="space-y-2">
              <Label className="text-muted-foreground">Data Requirements</Label>
              {dataReqsQ.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading…</p>
              ) : dataReqs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No data requirements defined for this product.</p>
              ) : (
                <div className="rounded-md border divide-y max-h-[180px] overflow-y-auto">
                  {dataReqs.map((d) => (
                    <div key={d.id} className="px-3 py-2">
                      {d.code && (
                        <p className="text-xs text-muted-foreground font-mono">{d.code}</p>
                      )}
                      <p className="text-sm font-medium">{d.name}</p>
                      {d.description && (
                        <p className="text-xs text-muted-foreground">{d.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Saving…' : isEdit ? 'Save Changes' : 'Register Product'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
