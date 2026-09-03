import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Check, Loader2 } from 'lucide-react';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { useIsFormValid } from '@/features/onboarding/useIsFormValid';
import { cn } from '@/lib/utils';

import { useGetExternalProductsQuery } from '../api';
import { externalProductsSchema, type ExternalProductsFormInput } from '../schemas';
import type { ProductsSelection } from '../types';

interface SelectProductStepProps {
  initial?: ProductsSelection;
  onSubmit: (selection: ProductsSelection) => void;
  onBack: () => void;
}

/**
 * Multi-select, mirroring the internal onboarding wizard's ProductsStep.tsx
 * exactly (toggle cards, one or more selections) — external registration
 * allows selecting more than one product, same as the internal wizard.
 * Pricing/billing cycle are resolved for the whole selection on the next
 * step (SelectPackageStep), not here.
 */
export function SelectProductStep({ initial, onSubmit, onBack }: SelectProductStepProps) {
  const { data: products = [], isLoading: productsLoading } = useGetExternalProductsQuery();
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);

  const form = useForm<ExternalProductsFormInput>({
    resolver: zodResolver(externalProductsSchema),
    defaultValues: {
      productIds: initial?.productIds ?? [],
      backendProductIds: initial?.backendProductIds ?? [],
    },
  });
  const { handleSubmit, control, formState: { errors } } = form;
  const isFormValid = useIsFormValid(control, externalProductsSchema);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <p className="text-sm text-slate-600">
        Select one or more products you wish to subscribe to. Funnel (client visibility portal) is included with
        every selection. Pricing and billing cycle are chosen on the next step.
      </p>

      {productsLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading products…
        </div>
      ) : (
        <Controller
          name="productIds"
          control={control}
          render={({ field }) => {
            const selectedIds = new Set(field.value);

            const toggle = (productId: string, backendId: string) => {
              const newIds = new Set(selectedIds);
              const currentBackendIds = new Set(form.getValues('backendProductIds'));
              if (newIds.has(productId)) {
                newIds.delete(productId);
                currentBackendIds.delete(backendId);
              } else {
                newIds.add(productId);
                currentBackendIds.add(backendId);
              }
              field.onChange(Array.from(newIds));
              form.setValue('backendProductIds', Array.from(currentBackendIds));
            };

            return (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeProducts.map((product) => {
                  const isSelected = selectedIds.has(product.id);
                  return (
                    <button
                      key={product.backendId}
                      type="button"
                      onClick={() => toggle(product.id, product.backendId)}
                      aria-pressed={isSelected}
                      className={cn(
                        'relative rounded-xl border-2 p-4 text-left transition',
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-slate-200 bg-white hover:border-primary/40 hover:bg-primary/[0.02]',
                      )}
                    >
                      {isSelected ? (
                        <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check className="h-3 w-3" />
                        </span>
                      ) : null}
                      <div className="text-sm font-semibold text-slate-900">{product.name}</div>
                      <p className="mt-1 text-xs text-slate-500">{product.description}</p>
                    </button>
                  );
                })}
              </div>
            );
          }}
        />
      )}

      {errors.productIds ? (
        <p className="text-xs font-medium text-destructive">{errors.productIds.message}</p>
      ) : null}

      <div className="flex justify-between pt-2">
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button type="submit" disabled={productsLoading || !isFormValid}>
          Continue
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </form>
  );
}
