import { Check, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useGetDirectoryClientsDropdownQuery } from '@/features/clients/directoryApi';
import { cn } from '@/lib/utils';

/** How many matches the list shows at once — the full client list is long. */
const MAX_SHOWN = 50;

/**
 * Create Payment Link's client: a searchable list of every client in the
 * caller's scope (`GET clients/dropdown`). `value` is the numeric client id
 * the payment link endpoint takes.
 */
export function PaymentLinkClientPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  value: number | null;
  onChange: (clientId: number) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { data: clients = [], isLoading } = useGetDirectoryClientsDropdownQuery();

  const selected = clients.find((c) => c.clientId === value) ?? null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (
      q
        ? clients.filter(
            (c) =>
              c.clientName.toLowerCase().includes(q) || (c.email ?? '').toLowerCase().includes(q),
          )
        : clients
    ).slice(0, MAX_SHOWN);
  }, [clients, query]);

  const pick = (clientId: number) => {
    onChange(clientId);
    setOpen(false);
    setQuery('');
  };

  // `modal`: the list is portalled outside the Create Payment Link dialog,
  // whose scroll lock otherwise swallows the mouse wheel over it (only
  // dragging the scrollbar worked) — a modal popover's own lock lets it scroll.
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className="h-10 w-full justify-between font-normal aria-invalid:border-destructive"
        >
          <span
            className={cn('truncate', !selected && 'text-muted-foreground')}
            title={selected?.clientName}
          >
            {selected ? selected.clientName : isLoading ? 'Loading clients…' : 'Select a client'}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[--radix-popover-trigger-width] min-w-[260px] p-2">
        <Input
          autoFocus
          type="search"
          placeholder="Search by name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mb-2 h-8"
          aria-label="Search clients"
        />
        <div role="listbox" className="max-h-64 overflow-y-auto">
          {isLoading ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading clients…</p>
          ) : matches.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No matching clients.</p>
          ) : (
            matches.map((client) => (
              <button
                key={client.id}
                type="button"
                role="option"
                aria-selected={client.clientId === value}
                className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                onClick={() => pick(client.clientId)}
              >
                <Check
                  className={cn(
                    'mt-0.5 h-3.5 w-3.5 shrink-0',
                    client.clientId === value ? 'opacity-100' : 'opacity-0',
                  )}
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className="block truncate" title={client.clientName}>
                    {client.clientName}
                  </span>
                  {client.email ? (
                    <span
                      className="block truncate text-xs text-muted-foreground"
                      title={client.email}
                    >
                      {client.email}
                    </span>
                  ) : null}
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
