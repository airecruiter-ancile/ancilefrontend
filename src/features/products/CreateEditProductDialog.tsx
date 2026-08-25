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
  useUpdateProductMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Product } from '@/types/domain';

const schema = z.object({
  name: z.string().min(1, 'Product name is required'),
  description: z.string().default(''),
  executionSystem: z.enum(['ATS', 'Funnel', 'External']),
  funnel: z.enum(['bundled', 'not_applicable']),
  status: z.enum(['active', 'inactive', 'archived']),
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

  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      description: '',
      executionSystem: 'ATS',
      funnel: 'bundled',
      status: 'active',
    },
  });

  useEffect(() => {
    if (open) {
      reset(
        product
          ? {
              name: product.name,
              description: product.description,
              executionSystem: product.executionSystem,
              funnel: product.funnel,
              status: product.status,
            }
          : { name: '', description: '', executionSystem: 'ATS', status: 'active' },
      );
    }
  }, [open, product, reset]);

  const onSubmit = async (values: Values) => {
    try {
      if (isEdit) {
        await updateProduct({ id: product.id, ...values }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" updated.` }));
      } else {
        await createProduct(values).unwrap();
        dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" created.` }));
      }
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({
          variant: 'destructive',
          message: isEdit ? 'Could not update product.' : 'Could not create product.',
        }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create / Edit Product</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="prod-name">
              Product Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="prod-name"
              placeholder="e.g. AI-Based Recruitment"
              {...register('name')}
            />
            {errors.name ? (
              <p className="text-xs font-medium text-destructive">{errors.name.message}</p>
            ) : null}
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
            <Label htmlFor="prod-exec">Execution System</Label>
            <select id="prod-exec" className={selectClass} {...register('executionSystem')}>
              <option value="ATS">ATS</option>
              <option value="Funnel">Funnel</option>
              <option value="External">External</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-funnel">Funnel</Label>
            <select id="prod-funnel" className={selectClass} {...register('funnel')}>
              <option value="bundled">Bundled (always included)</option>
              <option value="not_applicable">Not applicable</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-status">Status</Label>
            <select id="prod-status" className={selectClass} {...register('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="archived">Archived</option>
            </select>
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
              {isLoading ? 'Saving…' : 'Save Product'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
