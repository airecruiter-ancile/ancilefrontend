import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InvoicePager, InvoiceStatusTabs } from './InvoiceHistoryControls';

// 2026-12-18: Invoice history — status tabs with counts, and "Showing 1–10 of N".

describe('InvoiceStatusTabs', () => {
  it('All / Paid / Failed with their counts; the current one selected', () => {
    const onChange = vi.fn();
    render(
      <InvoiceStatusTabs value="all" counts={{ all: 12, paid: 10, failed: 2 }} onChange={onChange} />,
    );

    expect(screen.getByRole('tab', { name: /All\s*12/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Paid\s*10/ })).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(screen.getByRole('tab', { name: /Failed\s*2/ }));
    expect(onChange).toHaveBeenCalledWith('failed');
  });

  it('the other views (refunded, ACH, last per client) sit in "More"', () => {
    render(<InvoiceStatusTabs value="last_paid" counts={{}} onChange={vi.fn()} />);

    expect(screen.getAllByRole('tab').every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);
    expect(screen.getByRole('combobox', { name: 'More invoice views' })).toHaveTextContent(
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
