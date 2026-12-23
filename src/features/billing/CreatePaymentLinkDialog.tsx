import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Clock, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { useAppDispatch } from '@/app/hooks';
import { AppAlert } from '@/components/AppAlert';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PaymentLinkClientPicker } from '@/features/billing/PaymentLinkClientPicker';
import { PaymentLinkCouponField } from '@/features/billing/PaymentLinkCouponField';
import { PaymentLinkInvoiceFullPreview } from '@/features/billing/PaymentLinkInvoiceFullPreview';
import { PaymentLinkInvoicePreview } from '@/features/billing/PaymentLinkInvoicePreview';
import {
  DEFAULT_LINK_EXPIRY,
  LINK_EXPIRY_OPTIONS,
  linkExpiryLabel,
  useCreatePaymentLinkMutation,
  useGetPaymentLinkClientQuery,
  type Coupon,
  type CreatePaymentLinkArgs,
  type LinkExpiryMinutes,
  type PackagePriceType,
  type PaymentLinkResult,
  type RecurringInterval,
} from '@/features/billing/paymentLinkApi';
import {
  buildPaymentLinkPreview,
  formatMoney,
  type PreviewLine,
} from '@/features/billing/paymentLinkPreview';
import { useGetPackagesDropdownQuery } from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { copyToClipboard } from '@/lib/clipboard';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const RECURRING_OPTIONS = [
  { value: 'none', label: 'One-time' },
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
] as const;

const PRICE_TYPE_LABEL: Record<PackagePriceType, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
};

const PRICE_TYPE_SHORT: Record<PackagePriceType, string> = {
  WEEKLY: 'wk',
  MONTHLY: 'mo',
  YEARLY: 'yr',
};

const PRICE_TYPE_INTERVAL: Record<PackagePriceType, RecurringInterval> = {
  WEEKLY: 'week',
  MONTHLY: 'month',
  YEARLY: 'year',
};

const CYCLE_ORDER: PackagePriceType[] = ['WEEKLY', 'MONTHLY', 'YEARLY'];

const itemSchema = z.object({
  description: z.string().trim().min(1, 'Description is required').max(255),
  quantity: z.coerce.number().int('Whole number').min(1, 'At least 1').max(999, 'At most 999'),
  amount: z.coerce.number().positive('Price must be greater than 0'),
});

const customSchema = z.object({
  items: z.array(itemSchema).min(1, 'Add at least one item').max(20, 'At most 20 items'),
  currency: z.string().trim().length(3, 'Use a 3-letter code, e.g. usd'),
  recurringInterval: z.enum(['none', 'day', 'week', 'month', 'year']),
});

type CustomValues = z.infer<typeof customSchema>;

const EMPTY_ITEM = { description: '', quantity: 1, amount: undefined as unknown as number };
const CUSTOM_DEFAULTS: CustomValues = {
  items: [EMPTY_ITEM],
  currency: 'usd',
  recurringInterval: 'none',
};

const CUSTOM_FORM_ID = 'cpl-custom-form';

interface CreatePaymentLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens with this client already picked (the client page's Payment Links tab). */
  initialClientId?: number;
}

/**
 * Create Payment Link: pick the client, then a package (from the client's
 * package category, at one of its cycles) or custom line items, optionally
 * a coupon, and when the link expires (30 minutes to 24 hours — Stripe's
 * range) — with a live preview of the invoice Stripe emails after payment,
 * also full screen (Preview). The link is a Stripe checkout for that
 * client, single use.
 */
export function CreatePaymentLinkDialog({
  open,
  onOpenChange,
  initialClientId,
}: CreatePaymentLinkDialogProps) {
  const dispatch = useAppDispatch();
  const [createPaymentLink, { isLoading }] = useCreatePaymentLinkMutation();
  const [result, setResult] = useState<PaymentLinkResult | null>(null);
  const [clientId, setClientId] = useState<number | null>(null);
  const [clientMissing, setClientMissing] = useState(false);
  const [tab, setTab] = useState<'package' | 'custom'>('package');
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [selectedPriceType, setSelectedPriceType] = useState<PackagePriceType | null>(null);
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [expiresInMinutes, setExpiresInMinutes] = useState<LinkExpiryMinutes>(DEFAULT_LINK_EXPIRY);
  const [previewOpen, setPreviewOpen] = useState(false);

  const { data: client, isFetching: clientLoading } = useGetPaymentLinkClientQuery(
    clientId ?? 0,
    { skip: clientId === null },
  );
  const { data: packages = [], isLoading: packagesLoading } = useGetPackagesDropdownQuery();

  const form = useForm<CustomValues>({
    resolver: zodResolver(customSchema),
    defaultValues: CUSTOM_DEFAULTS,
  });
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const watched = useWatch({ control });

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setClientId(initialClientId ?? null);
    setClientMissing(false);
    setTab('package');
    setSelectedPackageId(null);
    setSelectedPriceType(null);
    setCoupon(null);
    setExpiresInMinutes(DEFAULT_LINK_EXPIRY);
    setPreviewOpen(false);
    reset(CUSTOM_DEFAULTS);
  }, [open, reset, initialClientId]);

  const currentClient = client && client.clientId === clientId ? client : null;

  // The client's package category's packages (any, for a client with no
  // package yet), each with the cycles it's priced at.
  const availablePackages = useMemo(() => {
    const categories = currentClient?.packageCategoryIds ?? [];
    return packages
      .filter(
        (pkg) =>
          categories.length === 0 ||
          (pkg.packageCategoryId != null && categories.includes(pkg.packageCategoryId)),
      )
      .map((pkg) => ({
        pkg,
        cycles: CYCLE_ORDER.flatMap((type) => {
          const price = pkg.pricing.find((p) => p.priceType === type && p.priceValue > 0);
          return price ? [{ priceType: type, priceValue: price.priceValue }] : [];
        }),
      }))
      .filter((entry) => entry.cycles.length > 0);
  }, [packages, currentClient]);

  const pickClient = (id: number) => {
    setClientId(id);
    setClientMissing(false);
    // Another client may be in another category — start the package over.
    setSelectedPackageId(null);
    setSelectedPriceType(null);
  };

  const selectedEntry = availablePackages.find((e) => e.pkg.id === selectedPackageId) ?? null;
  const selectedCycle = selectedEntry?.cycles.find((c) => c.priceType === selectedPriceType) ?? null;

  const customCurrency = (watched.currency ?? 'usd').trim().toLowerCase() || 'usd';
  const currency = tab === 'package' ? 'usd' : customCurrency;
  const customInterval =
    watched.recurringInterval && watched.recurringInterval !== 'none'
      ? watched.recurringInterval
      : null;
  const interval: RecurringInterval | null =
    tab === 'package'
      ? selectedPriceType
        ? PRICE_TYPE_INTERVAL[selectedPriceType]
        : null
      : customInterval;

  const previewLines: PreviewLine[] = useMemo(() => {
    if (tab === 'package') {
      if (!selectedEntry || !selectedCycle) return [];
      const lines: PreviewLine[] = [
        {
          description: `${selectedEntry.pkg.name} · ${PRICE_TYPE_LABEL[selectedCycle.priceType]}`,
          quantity: 1,
          unitCents: Math.round(selectedCycle.priceValue * 100),
          recurring: true,
        },
      ];
      if (selectedEntry.pkg.setupFee && selectedEntry.pkg.setupFee > 0) {
        lines.push({
          description: `${selectedEntry.pkg.name} — setup fee`,
          quantity: 1,
          unitCents: Math.round(selectedEntry.pkg.setupFee * 100),
          recurring: false,
        });
      }
      return lines;
    }
    return (watched.items ?? []).flatMap((item) => {
      const amount = Number(item?.amount);
      const quantity = Number(item?.quantity);
      if (!Number.isFinite(amount) || amount <= 0) return [];
      return [
        {
          description: item?.description?.trim() ?? '',
          quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 1,
          unitCents: Math.round(amount * 100),
          recurring: customInterval !== null,
        },
      ];
    });
  }, [tab, selectedEntry, selectedCycle, watched.items, customInterval]);

  const preview = useMemo(
    () => buildPaymentLinkPreview({ lines: previewLines, coupon, currency, interval }),
    [previewLines, coupon, currency, interval],
  );

  const submit = async (args: CreatePaymentLinkArgs) => {
    try {
      const created = await createPaymentLink(args).unwrap();
      setResult(created);
      dispatch(toastPushed({ variant: 'success', message: 'Payment link created.' }));
    } catch (err) {
      const error = parseApiError(err, 'Could not create payment link.');
      dispatch(toastPushed({ variant: 'destructive', message: error.message }));
    }
  };

  const couponArg = {
    ...(coupon && !preview.couponNotApplicable && { couponId: coupon.id }),
    expiresInMinutes,
  };

  const handleCreatePackageLink = () => {
    if (clientId === null) {
      setClientMissing(true);
      return;
    }
    if (!selectedPackageId || !selectedPriceType) return;
    void submit({
      clientId,
      mode: 'package',
      packageId: selectedPackageId,
      priceType: selectedPriceType,
      ...couponArg,
    });
  };

  const onSubmitCustom = (values: CustomValues) => {
    if (clientId === null) {
      setClientMissing(true);
      return;
    }
    void submit({
      clientId,
      mode: 'custom',
      items: values.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        amountCents: Math.round(item.amount * 100),
      })),
      currency: values.currency.toLowerCase(),
      ...(values.recurringInterval !== 'none' && { recurringInterval: values.recurringInterval }),
      ...couponArg,
    });
  };

  const copyUrl = () => {
    if (!result) return;
    copyToClipboard(result.url)
      .then(() => dispatch(toastPushed({ variant: 'success', message: 'Link copied.' })))
      .catch(() => dispatch(toastPushed({ variant: 'destructive', message: "Couldn't copy link." })));
  };

  const handleClose = (o: boolean) => {
    if (!o) setResult(null);
    onOpenChange(o);
  };

  const noEmail = currentClient !== null && currentClient.billingEmail === null;
  const canCreate =
    !isLoading &&
    !noEmail &&
    (tab === 'custom' || (selectedPackageId !== null && selectedPriceType !== null));

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className={cn(
          'max-h-[calc(var(--vh)*92)] overflow-y-auto',
          result ? 'sm:max-w-lg' : 'sm:max-w-5xl',
        )}
      >
        <DialogHeader>
          <DialogTitle>Create Payment Link</DialogTitle>
          {!result ? (
            <DialogDescription>
              A Stripe checkout for one client — single use, valid for{' '}
              {linkExpiryLabel(expiresInMinutes)}.
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {result ? (
          <div className="space-y-4 pt-1">
            <p className="text-sm text-muted-foreground">
              Send this link to the client. It can be paid once, and Stripe emails the invoice to{' '}
              <span className="font-medium text-foreground">{result.billingEmail}</span> after
              payment.
            </p>
            <div className="flex items-center gap-1">
              <Input readOnly value={result.url} className="flex-1 font-mono text-xs" />
              <Button type="button" size="icon" variant="ghost" onClick={copyUrl}>
                <Copy className="h-4 w-4" />
                <span className="sr-only">Copy to clipboard</span>
              </Button>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Due on payment</dt>
                <dd className="font-semibold tabular-nums">
                  {result.amountDueCents !== null
                    ? formatMoney(result.amountDueCents, currency)
                    : formatMoney(preview.totalCents, currency)}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" aria-hidden />
                  Expires
                </dt>
                <dd className="font-medium">{formatDateTime(result.expiresAt)}</dd>
              </div>
            </dl>
            <DialogFooter className="pt-2">
              <Button type="button" onClick={() => handleClose(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cpl-client">
                    Client <span className="text-destructive">*</span>
                  </Label>
                  <PaymentLinkClientPicker
                    id="cpl-client"
                    value={clientId}
                    onChange={pickClient}
                    invalid={clientMissing}
                  />
                  {clientMissing ? (
                    <p className="text-xs text-destructive">Pick the client to bill.</p>
                  ) : null}
                  {noEmail ? (
                    <p className="text-xs text-destructive">
                      This client has no email on file — add one before sending a payment link.
                    </p>
                  ) : null}
                </div>

                <Tabs value={tab} onValueChange={(v) => setTab(v as 'package' | 'custom')}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="package">Existing Package</TabsTrigger>
                    <TabsTrigger value="custom">Custom Amount</TabsTrigger>
                  </TabsList>

                  <TabsContent value="package" className="pt-3">
                    {clientId === null ? (
                      <AppAlert
                        variant="info"
                        description="Pick a client to see the packages for their category."
                      />
                    ) : packagesLoading || clientLoading ? (
                      <div className="space-y-2">
                        {[0, 1].map((i) => (
                          <Skeleton key={i} className="h-20 w-full" />
                        ))}
                      </div>
                    ) : availablePackages.length === 0 ? (
                      <AppAlert
                        variant="warning"
                        description="No packages with active pricing in this client's package category."
                      />
                    ) : (
                      <div className="space-y-2">
                        {(currentClient?.packageCategoryIds.length ?? 0) > 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Packages in the category of {currentClient?.clientName}'s current
                            package.
                          </p>
                        ) : null}
                        <div
                          className="max-h-80 space-y-2 overflow-y-auto pr-1"
                          role="radiogroup"
                          aria-label="Package options"
                        >
                          {availablePackages.map(({ pkg, cycles }) => (
                            <div
                              key={pkg.id}
                              className={cn(
                                'rounded-lg border-2 p-3 transition',
                                selectedPackageId === pkg.id
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border bg-card',
                              )}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                                <span className="text-sm font-semibold">{pkg.name}</span>
                                {pkg.setupFee && pkg.setupFee > 0 ? (
                                  <span className="text-xs text-muted-foreground">
                                    + {formatMoney(Math.round(pkg.setupFee * 100), 'usd')} setup fee
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                                {cycles.map((c) => {
                                  const isSelected =
                                    selectedPackageId === pkg.id &&
                                    selectedPriceType === c.priceType;
                                  return (
                                    <button
                                      key={c.priceType}
                                      type="button"
                                      role="radio"
                                      aria-checked={isSelected}
                                      onClick={() => {
                                        setSelectedPackageId(pkg.id);
                                        setSelectedPriceType(c.priceType);
                                      }}
                                      className={cn(
                                        'flex items-center justify-between rounded-md border-2 px-2.5 py-1.5 text-left text-xs transition',
                                        isSelected
                                          ? 'border-primary bg-primary/10'
                                          : 'border-border bg-background hover:border-primary/40',
                                      )}
                                    >
                                      <span>
                                        <span className="block font-medium">
                                          {PRICE_TYPE_LABEL[c.priceType]}
                                        </span>
                                        <span className="text-muted-foreground">
                                          {formatMoney(Math.round(c.priceValue * 100), 'usd')}/
                                          {PRICE_TYPE_SHORT[c.priceType]}
                                        </span>
                                      </span>
                                      {isSelected ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="custom" className="pt-3">
                    <form
                      id={CUSTOM_FORM_ID}
                      onSubmit={(e) => void handleSubmit(onSubmitCustom)(e)}
                      className="space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>
                            Items <span className="text-destructive">*</span>
                          </Label>
                          <span className="text-xs text-muted-foreground">
                            {fields.length}/20
                          </span>
                        </div>
                        <div className="hidden grid-cols-[minmax(0,1fr)_4.5rem_7rem_2.25rem] gap-2 text-xs text-muted-foreground sm:grid">
                          <span>Description</span>
                          <span>Qty</span>
                          <span>Price</span>
                          <span />
                        </div>
                        {fields.map((field, index) => {
                          const itemErrors = errors.items?.[index];
                          return (
                            <div key={field.id} className="space-y-1">
                              <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_7rem_2.25rem] gap-2">
                                <Input
                                  aria-label={`Item ${index + 1} description`}
                                  placeholder="e.g. Onboarding fee"
                                  aria-invalid={!!itemErrors?.description}
                                  className="col-span-4 sm:col-span-1"
                                  {...register(`items.${index}.description`)}
                                />
                                <Input
                                  aria-label={`Item ${index + 1} quantity`}
                                  type="number"
                                  min="1"
                                  step="1"
                                  aria-invalid={!!itemErrors?.quantity}
                                  {...register(`items.${index}.quantity`)}
                                />
                                <Input
                                  aria-label={`Item ${index + 1} price`}
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  placeholder="500.00"
                                  aria-invalid={!!itemErrors?.amount}
                                  className="col-span-2 sm:col-span-1"
                                  {...register(`items.${index}.amount`)}
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-10 w-9"
                                  disabled={fields.length === 1}
                                  onClick={() => remove(index)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  <span className="sr-only">Remove item {index + 1}</span>
                                </Button>
                              </div>
                              {itemErrors ? (
                                <p className="text-xs text-destructive">
                                  {itemErrors.description?.message ??
                                    itemErrors.quantity?.message ??
                                    itemErrors.amount?.message}
                                </p>
                              ) : null}
                            </div>
                          );
                        })}
                        {errors.items?.root?.message || errors.items?.message ? (
                          <p className="text-xs text-destructive">
                            {errors.items?.root?.message ?? errors.items?.message}
                          </p>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={fields.length >= 20}
                          onClick={() => append(EMPTY_ITEM)}
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                          Add item
                        </Button>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="cpl-currency">
                            Currency <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id="cpl-currency"
                            placeholder="usd"
                            aria-invalid={!!errors.currency}
                            {...register('currency')}
                          />
                          {errors.currency && (
                            <p className="text-xs text-destructive">{errors.currency.message}</p>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cpl-recurring">Billing</Label>
                          <Controller
                            name="recurringInterval"
                            control={control}
                            render={({ field }) => (
                              <Select value={field.value} onValueChange={field.onChange}>
                                <SelectTrigger id="cpl-recurring">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {RECURRING_OPTIONS.map((o) => (
                                    <SelectItem key={o.value} value={o.value}>
                                      {o.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          />
                        </div>
                      </div>
                    </form>
                  </TabsContent>
                </Tabs>

                <PaymentLinkCouponField
                  value={coupon?.id ?? null}
                  onChange={setCoupon}
                  currency={currency}
                  recurring={interval !== null}
                />

                <div className="space-y-1.5">
                  <Label htmlFor="cpl-expiry">Link expires after</Label>
                  <Select
                    value={String(expiresInMinutes)}
                    onValueChange={(v) => setExpiresInMinutes(Number(v) as LinkExpiryMinutes)}
                  >
                    <SelectTrigger id="cpl-expiry">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LINK_EXPIRY_OPTIONS.map((o) => (
                        <SelectItem key={o.minutes} value={String(o.minutes)}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Stripe allows a checkout link 30 minutes to 24 hours; unpaid by then, it expires.
                  </p>
                </div>
              </div>

              <PaymentLinkInvoicePreview
                client={currentClient}
                preview={preview}
                coupon={coupon}
                currency={currency}
                expiresInMinutes={expiresInMinutes}
                onPreview={() => setPreviewOpen(true)}
              />
            </div>

            <PaymentLinkInvoiceFullPreview
              open={previewOpen}
              onOpenChange={setPreviewOpen}
              client={currentClient}
              preview={preview}
              coupon={coupon}
              currency={currency}
              expiresInMinutes={expiresInMinutes}
            />

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              {tab === 'package' ? (
                <Button type="button" onClick={handleCreatePackageLink} disabled={!canCreate}>
                  {isLoading ? 'Creating…' : 'Create Link'}
                </Button>
              ) : (
                <Button type="submit" form={CUSTOM_FORM_ID} disabled={!canCreate}>
                  {isLoading ? 'Creating…' : 'Create Link'}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
