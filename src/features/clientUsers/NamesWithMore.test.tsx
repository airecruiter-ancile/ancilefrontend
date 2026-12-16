import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NamesWithMore } from './NamesWithMore';

describe('NamesWithMore (Client / Company cells)', () => {
  it('shows only the first name and a "+N" chip for the rest', () => {
    render(<NamesWithMore names={['Watson Tank Co', 'Ace 1 Logistics', 'Ceren Delivery']} label="companies" />);

    expect(screen.getByText('Watson Tank Co')).toHaveAttribute('title', 'Watson Tank Co');
    expect(screen.queryByText('Ace 1 Logistics')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show all 3 companies' })).toHaveTextContent('+2');
  });

  it('drops repeats and empty names (users on many clients of one company)', () => {
    render(<NamesWithMore names={['Kanaan Express', '', 'Kanaan Express']} label="companies" />);

    expect(screen.getByText('Kanaan Express')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('leaves the cell blank when there is nothing (EmptyValue)', () => {
    const { container } = render(<NamesWithMore names={[]} label="clients" />);

    expect(container).toBeEmptyDOMElement();
  });
});
