import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InvoiceClientFilter } from './InvoiceClientFilter';

// 2026-12-17: Invoice history's client filter — a searchable list of every
// client; picks the Client id the invoices endpoint filters on.

vi.mock('@/features/clients/directoryApi', () => ({
  useGetDirectoryClientsDropdownQuery: () => ({
    data: [
      { id: 'uuid-lone-star', clientId: 41, clientName: 'Lone Star Truck & Freight', email: null },
      { id: 'uuid-johnston', clientId: 42, clientName: 'Johnston Trucking, Inc.', email: null },
    ],
    isLoading: false,
  }),
}));

describe('InvoiceClientFilter', () => {
  it('searches the clients and picks one by its id', () => {
    const onChange = vi.fn();
    render(<InvoiceClientFilter value={null} onChange={onChange} />);

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by client' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search clients' }), {
      target: { value: 'john' },
    });

    expect(screen.queryByRole('option', { name: 'Lone Star Truck & Freight' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Johnston Trucking, Inc.' }));

    expect(onChange).toHaveBeenCalledWith('uuid-johnston');
  });

  it('shows the picked client and clears back to all clients', () => {
    const onChange = vi.fn();
    render(<InvoiceClientFilter value="uuid-lone-star" onChange={onChange} />);

    expect(screen.getByRole('combobox', { name: 'Filter by client' })).toHaveTextContent(
      'Lone Star Truck & Freight',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear client filter' }));

    expect(onChange).toHaveBeenCalledWith(null);
  });
});
