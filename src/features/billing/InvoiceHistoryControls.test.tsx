import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InvoicePager, InvoiceStatusTabs } from './InvoiceHistoryControls';

// 2026-12-18: Invoice history — status tabs with counts, and "Showing 1–10 of N".

describe('InvoiceStatusTabs', () => {
  // 2026-12-22: one dropdown — All / Paid / Failed with counts, then the other views.
  it('shows the current view with its count', () => {
    render(
      <InvoiceStatusTabs value="paid" counts={{ all: 12, paid: 10, failed: 2 }} onChange={vi.fn()} />,
    );

    expect(screen.getByRole('combobox', { name: 'Invoice view' })).toHaveTextContent('Paid (10)');
  });

  it('the other views (refunded, ACH, last per client) are in the same dropdown', () => {
    render(<InvoiceStatusTabs value="last_paid" counts={{}} onChange={vi.fn()} />);

    expect(screen.getByRole('combobox', { name: 'Invoice view' })).toHaveTextContent(
      'Last paid (per client)',
    );
  });
});

describe('InvoicePager', () => {
  it('"Showing 11–20 of 45 invoices"; previous and next pages', () => {
    const onPageChange = vi.fn();
    render(
      <InvoicePager
        page={2}
        pageSize={10}
        total={45}
        totalPages={5}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
      />,
    );

    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 11–20 of 45 invoices');
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange.mock.calls).toEqual([[1], [3]]);
  });

  it('the last page shows what it has; no next', () => {
    render(
      <InvoicePager page={5} pageSize={10} total={45} totalPages={5} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />,
    );

    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 41–45 of 45 invoices');
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});
