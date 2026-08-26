import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, Eye, EyeOff, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
  productCode: z.string().min(1, 'Product code is required'),
  description: z.string().default(''),
  version: z.string().optional(),
  syncEndpoint: z.string().url('Must be a valid URL').or(z.literal('')).optional(),
  productType: z.enum(['STARTER', 'PROFESSIONAL', 'ENTERPRISE']),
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
  const [logoPreview, setLogoPreview] = useState<string>('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', productCode: '', description: '', version: '1.0', syncEndpoint: '', productType: 'STARTER', status: 'ACTIVE' },
  });

  useEffect(() => {
    if (open) {
      setCredentials(null);
      setLogoFile(null);
      setLogoPreview(product?.logoUrl ?? '');
      reset(
        product
          ? {
              name: product.name,
              productCode: product.productCode,
              description: product.description,
              version: product.version ?? '1.0',
              syncEndpoint: product.syncEndpoint ?? '',
              productType: product.productType,
              status: product.status === 'active' ? 'ACTIVE' : 'INACTIVE',
            }
          : { name: '', productCode: '', description: '', version: '1.0', syncEndpoint: '', productType: 'STARTER', status: 'ACTIVE' },
      );
    }
  }, [open, product, reset]);

  const handleFileSelect = (file: File) => {
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeLogo = () => {
    setLogoFile(null);
    setLogoPreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onSubmit = async (values: Values) => {
    try {
      if (isEdit) {
        await updateProduct({
          backendId: product.backendId,
          name: values.name,
          description: values.description,
          logo: logoFile ?? undefined,
          version: values.version || undefined,
          syncEndpoint: values.syncEndpoint || undefined,
          productType: values.productType,
          status: values.status,
        }).unwrap();
        dispatch(toastPushed({ variant: 'success', message: `Product "${values.name}" updated.` }));
        onOpenChange(false);
      } else {
        const result = await createProduct({
          name: values.name,
          productCode: values.productCode,
          description: values.description,
          logo: logoFile ?? undefined,
          version: values.version || undefined,
          syncEndpoint: values.syncEndpoint || undefined,
          productType: values.productType,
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
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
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
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-code">
              Product Code <span className="text-destructive">*</span>
            </Label>
            <Input
              id="prod-code"
              placeholder="e.g. AI_RECRUITER"
              {...register('productCode')}
              disabled={isEdit}
            />
            {errors.productCode && (
              <p className="text-xs font-medium text-destructive">{errors.productCode.message}</p>
            )}
            {!isEdit && (
              <p className="text-xs text-muted-foreground">UPPER_SNAKE_CASE. Used to generate the Product Key.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-desc">Description</Label>
            <Textarea id="prod-desc" rows={3} placeholder="Brief product description" {...register('description')} />
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="prod-version">Version</Label>
              <Input id="prod-version" placeholder="e.g. 1.0" {...register('version')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-type">Product Type</Label>
              <select id="prod-type" className={selectClass} {...register('productType')}>
                <option value="STARTER">Starter</option>
                <option value="PROFESSIONAL">Professional</option>
                <option value="ENTERPRISE">Enterprise</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-status">Status</Label>
              <select id="prod-status" className={selectClass} {...register('status')}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>

          {/* Logo upload */}
          <div className="space-y-1.5">
            <Label>Logo / Image</Label>
            <div className="flex items-start gap-3">
              {/* Preview */}
              {logoPreview ? (
                <div className="relative h-16 w-16 shrink-0">
                  <img
                    src={logoPreview}
                    alt="Logo preview"
                    className="h-16 w-16 rounded-md border object-cover"
                    onError={() => setLogoPreview('')}
                  />
                  <button
                    type="button"
                    onClick={removeLogo}
                    className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/80"
                    aria-label="Remove logo"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed bg-muted text-muted-foreground">
                  <ImagePlus className="h-6 w-6" />
                </div>
              )}

              {/* Upload button */}
              <div className="flex flex-col gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {logoPreview ? 'Change image' : 'Upload image'}
                </Button>
                <p className="text-xs text-muted-foreground">
                  JPEG, PNG, GIF, WebP or SVG · max 2 MB
                </p>
              </div>
            </div>

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelect(file);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-sync">Sync / Communication Endpoint</Label>
            <Input
              id="prod-sync"
              placeholder="https://yourproduct.example.com/business-suite/sync"
              {...register('syncEndpoint')}
            />
            {errors.syncEndpoint && (
              <p className="text-xs font-medium text-destructive">{errors.syncEndpoint.message}</p>
            )}
            <p className="text-xs text-muted-foreground">
              The endpoint Business Suite will call to deliver subscription and feature events.
            </p>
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
