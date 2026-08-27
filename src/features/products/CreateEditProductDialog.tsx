import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import type { CreateProductResult } from '@/features/products/api';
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

function SecretRevealBox({ label, value }: { label: string; value: string }) {
  const [visible, setVisible] = useState(false);
  const dispatch = useAppDispatch();

  const copy = () => {
    navigator.clipboard.writeText(value).then(() => {
      dispatch(toastPushed({ variant: 'success', message: `${label} copied.` }));
    });
  };

  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          readOnly
          value={visible ? value : '•'.repeat(Math.min(value.length, 32))}
          className="font-mono text-xs"
        />
        <Button type="button" size="icon" variant="ghost" onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
        <Button type="button" size="icon" variant="ghost" onClick={copy}>
          <Copy className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function CreateEditProductDialog({ open, onOpenChange, product }: Props) {
  const dispatch = useAppDispatch();
  const [createProduct, { isLoading: isCreating }] = useCreateProductMutation();
  const [updateProduct, { isLoading: isUpdating }] = useUpdateProductMutation();
  const isLoading = isCreating || isUpdating;
  const isEdit = !!product;

  const [credentials, setCredentials] = useState<CreateProductResult | null>(null);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '', status: 'ACTIVE' },
  });

  useEffect(() => {
    if (open) {
      setCredentials(null);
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
        setCredentials(result);
        dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" created.` }));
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

  if (credentials) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Product Created — Save Your Credentials</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Copy the Product Key and Secret now. The secret will <strong>never be shown again</strong>.
          </p>
          <div className="space-y-3">
            <SecretRevealBox label="Product Key" value={credentials.productKey} />
            <SecretRevealBox label="Product Secret" value={credentials.productSecret} />
          </div>
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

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
            <Textarea id="prod-desc" rows={3} placeholder="Brief product description" {...register('description')} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-status">Status</Label>
            <select id="prod-status" className={selectClass} {...register('status')}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          {isEdit && product?.productKey && (
            <div className="rounded-md border bg-muted/40 p-3 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Product Key (read-only)</p>
              <p className="font-mono text-sm">{product.productKey}</p>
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
