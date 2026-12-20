import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SelectPackageStep } from './SelectPackageStep';

// 2026-12-18: ATS Funnl "Add a facility" links — only the chosen category's
// packages are offered, and the package ATS Funnl picked opens selected.

const pkg = (id: string, name: string, packageCategoryId: number, monthly: number) => ({
  id,
  name,
  description: null,
  packageCategoryId,
  products: [],
  pricing: [
    { priceType: 'WEEKLY', priceValue: Math.round(monthly / 4) },
    { priceType: 'MONTHLY', priceValue: monthly },
  ],
});

vi.mock('../api', () => ({
  useGetExternalPackageCatalogQuery: () => ({
    data: [
      pkg('p46', 'Fedex P&d Essential Plan', 2, 1199),
      pkg('p47', 'Fedex P&d Pro Plan', 2, 1699),
      pkg('p60', 'Linehaul Essential Plan', 5, 999),
    ],
    isLoading: false,
  }),
  useGetExternalPackageCategoriesDropdownQuery: () => ({
    data: [
      { packageCategoryId: 2, isPrimary: true },
      { packageCategoryId: 5, isPrimary: true },
    ],
  }),
}));

describe('SelectPackageStep — facility link', () => {
  it("offers only the category's packages", () => {
    render(<SelectPackageStep packageCategoryId={2} onSubmit={vi.fn()} onBack={vi.fn()} />);

    expect(screen.getByText('Fedex P&d Essential Plan')).toBeInTheDocument();
    expect(screen.getByText('Fedex P&d Pro Plan')).toBeInTheDocument();
    expect(screen.queryByText('Linehaul Essential Plan')).not.toBeInTheDocument();
  });

  it('opens with the picked package selected (monthly), ready to continue', async () => {
    const onSubmit = vi.fn();
    render(
      <SelectPackageStep packageCategoryId={2} preselectPackageId="p46" onSubmit={onSubmit} onBack={vi.fn()} />,
    );

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Monthly — \$1,199/ })).toHaveAttribute('aria-checked', 'true'),
    );
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        selections: [expect.objectContaining({ packageId: 'p46', billingCycle: 'monthly', isMain: true })],
      }),
    );
  });

  // 2026-12-20, UAT: the facility's package is already chosen — it can be
  // looked at, not unselected or swapped (that showed "Select at least one
  // package").
  it('locked: the picked package stays selected, others are disabled, Continue moves on', async () => {
    const onSubmit = vi.fn();
    render(
      <SelectPackageStep packageCategoryId={2} preselectPackageId="p46" locked onSubmit={onSubmit} onBack={vi.fn()} />,
    );
    const picked = screen.getByRole('radio', { name: /Monthly — \$1,199/ });
    await waitFor(() => expect(picked).toHaveAttribute('aria-checked', 'true'));

    expect(picked).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Monthly — \$1,699/ })).toBeDisabled();
    fireEvent.click(picked);
    expect(picked).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('Select at least one package.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ selections: [expect.objectContaining({ packageId: 'p46' })] }),
    );
  });

  it('without filters: every package, as before', () => {
    render(<SelectPackageStep onSubmit={vi.fn()} onBack={vi.fn()} />);

    expect(screen.getByText('Linehaul Essential Plan')).toBeInTheDocument();
  });
});
