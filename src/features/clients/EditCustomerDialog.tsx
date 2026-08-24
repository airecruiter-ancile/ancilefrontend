import { zodResolver } from '@hookform/resolvers/zod';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { selectSession } from '@/features/auth/authSlice';
import { useUpdateClientMutation } from '@/features/clients/api';
import { toastPushed } from '@/features/ui/toastSlice';
import type { Client, CompanySize, Industry } from '@/types/domain';

const INDUSTRIES: Industry[] = [
  'Logistics',
  'Retail',
  'Manufacturing',
  'Healthcare',
  'Services',
  'Technology',
];

const COMPANY_SIZES: CompanySize[] = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1000+',
];

const schema = z.object({
  companyLegalName: z.string().min(1, 'Company name is required'),
  registrationNo: z.string().optional(),
  industry: z.enum([
    'Logistics',
    'Retail',
    'Manufacturing',
    'Healthcare',
    'Services',
    'Technology',
  ]),
  companySize: z
    .enum(['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'])
    .optional(),
  address: z.string().optional(),
  contactName: z.string().min(1, 'Contact name is required'),
  contactJobTitle: z.string().optional(),
  contactEmail: z.string().email('Enter a valid email address'),
  contactPhone: z.string().optional(),
});

type Values = z.infer<typeof schema>;

interface EditCustomerDialogProps {
  client: Client;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCustomerDialog({
  client,
  open,
  onOpenChange,
}: EditCustomerDialogProps) {
  const dispatch = useAppDispatch();
  const session = useAppSelector(selectSession);
  const [updateClient, { isLoading }] = useUpdateClientMutation();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      companyLegalName: '',
      registrationNo: '',
      industry: 'Technology',
      companySize: undefined,
      address: '',
      contactName: '',
      contactJobTitle: '',
      contactEmail: '',
      contactPhone: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      companyLegalName: client.companyLegalName ?? client.name,
      registrationNo: client.registrationNo ?? '',
      industry: client.industry,
      companySize: client.companySize,
      address: client.address ?? '',
      contactName: client.contactName,
      contactJobTitle: client.contactJobTitle ?? '',
      contactEmail: client.contactEmail,
      contactPhone: client.contactPhone ?? '',
    });
  }, [open, client, reset]);

  const onSubmit = async (values: Values) => {
    try {
      await updateClient({
        id: client.id,
        actor: session?.displayName ?? 'BM Admin',
        ...values,
      }).unwrap();
      dispatch(
        toastPushed({ variant: 'success', message: 'Customer details saved.' }),
      );
      onOpenChange(false);
    } catch {
      dispatch(
        toastPushed({ variant: 'destructive', message: 'Could not save changes.' }),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Customer — {client.name}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 pt-2">

          {/* ── COMPANY INFORMATION ── */}
          <div className="space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground border-b pb-1.5">
              Company Information
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ec-company-name">
                  Company Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ec-company-name"
                  {...register('companyLegalName')}
                />
                {errors.companyLegalName && (
                  <p className="text-xs text-destructive">
                    {errors.companyLegalName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-reg-no">Registration Number</Label>
                <Input id="ec-reg-no" {...register('registrationNo')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-industry">Industry</Label>
                <Controller
                  name="industry"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="ec-industry">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INDUSTRIES.map((ind) => (
                          <SelectItem key={ind} value={ind}>
                            {ind}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-company-size">Company Size</Label>
                <Controller
                  name="companySize"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value ?? ''}
                      onValueChange={(v) =>
                        field.onChange(v === '' ? undefined : (v as CompanySize))
                      }
                    >
                      <SelectTrigger id="ec-company-size">
                        <SelectValue placeholder="Select size…" />
                      </SelectTrigger>
                      <SelectContent>
                        {COMPANY_SIZES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ec-address">Company Address</Label>
              <Textarea
                id="ec-address"
                rows={3}
                className="resize-none"
                {...register('address')}
              />
            </div>
          </div>

          {/* ── PRIMARY CONTACT ── */}
          <div className="space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground border-b pb-1.5">
              Primary Contact
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ec-contact-name">
                  Contact Name <span className="text-destructive">*</span>
                </Label>
                <Input id="ec-contact-name" {...register('contactName')} />
                {errors.contactName && (
                  <p className="text-xs text-destructive">
                    {errors.contactName.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-job-title">Job Title</Label>
                <Input id="ec-job-title" {...register('contactJobTitle')} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-email">
                  Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ec-email"
                  type="email"
                  {...register('contactEmail')}
                />
                {errors.contactEmail && (
                  <p className="text-xs text-destructive">
                    {errors.contactEmail.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-phone">Phone</Label>
                <Input id="ec-phone" {...register('contactPhone')} />
              </div>
            </div>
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
              {isLoading ? 'Saving…' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
