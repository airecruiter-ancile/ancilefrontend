import { fireEvent, render, screen, within } from '@testing-library/react';
import { cloneElement, createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NamesWithMore } from './NamesWithMore';

// Opening a real Radix tooltip in jsdom costs 15–20 s of CPU here (see
// src/test/popoverDouble.tsx); this stand-in opens on hover / focus.
vi.mock('@/components/ui/tooltip', () => {
  const Open = createContext<[boolean, (open: boolean) => void]>([false, () => undefined]);
  return {
    TooltipProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    Tooltip: ({ children }: { children: ReactNode }) => {
      const state = useState(false);
      return <Open.Provider value={state}>{children}</Open.Provider>;
    },
    TooltipTrigger: ({ children }: { children: ReactElement }) => {
      const [, setOpen] = useContext(Open);
      return cloneElement(children as ReactElement<Record<string, unknown>>, {
        onFocus: () => setOpen(true),
        onMouseEnter: () => setOpen(true),
      });
    },
    TooltipContent: ({ children }: { children: ReactNode }) => {
      const [open] = useContext(Open);
      return open ? <div role="tooltip">{children}</div> : null;
    },
  };
});

describe('NamesWithMore (Client / Company cells)', () => {
  it('shows only the first name and a "+N" chip for the rest', () => {
    render(<NamesWithMore names={['Watson Tank Co', 'Ace 1 Logistics', 'Ceren Delivery']} label="companies" />);

    expect(screen.getByText('Watson Tank Co')).toHaveAttribute('title', 'Watson Tank Co');
    expect(screen.queryByText('Ace 1 Logistics')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show 2 more companies' })).toHaveTextContent('+2');
  });

  it('the hover list holds only the rest — not the name already shown', () => {
    render(<NamesWithMore names={['Watson Tank Co', 'Ace 1 Logistics', 'Ceren Delivery']} label="companies" />);

    fireEvent.focus(screen.getByRole('button', { name: 'Show 2 more companies' }));
    const list = screen.getByRole('tooltip');

    expect(within(list).getByText('Ace 1 Logistics')).toBeInTheDocument();
    expect(within(list).getByText('Ceren Delivery')).toBeInTheDocument();
    expect(within(list).queryByText('Watson Tank Co')).not.toBeInTheDocument();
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
