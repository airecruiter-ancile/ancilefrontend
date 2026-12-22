import { Check, ChevronsUpDown, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useGetDirectoryClientsDropdownQuery } from '@/features/clients/directoryApi';
import { cn } from '@/lib/utils';

/** How many matches the list shows at once — the full client list is long. */
const MAX_SHOWN = 50;

/**
 * Invoice history's client filter: a searchable list of every client in the
 * caller's scope (`GET clients/dropdown`). `value` is the Client id (uuid)
 * the invoices endpoint's `clientId` filter takes; null = all clients.
 */
export function InvoiceClientFilter({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (clientId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { data: clients = [], isLoading } = useGetDirectoryClientsDropdownQuery();

  const selected = clients.find((c) => c.id === value) ?? null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? clients.filter((c) => c.clientName.toLowerCase().includes(q)) : clients).slice(
      0,
      MAX_SHOWN,
    );
  }, [clients, query]);

  const pick = (clientId: string | null) => {
    onChange(clientId);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label="Filter by client"
            className="h-9 w-[170px] justify-between font-normal"
          >
            <span className="truncate" title={selected?.clientName}>
              {selected ? selected.clientName : 'All clients'}
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[280px] p-2">
          <Input
            autoFocus
            type="search"
            placeholder="Search clients"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="mb-2 h-8"
            aria-label="Search clients"
          />
          <div role="listbox" className="max-h-64 overflow-y-auto">
            <button
              type="button"
              role="option"
              aria-selected={value === null}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              onClick={() => pick(null)}
            >
              <Check
                className={cn('h-3.5 w-3.5', value === null ? 'opacity-100' : 'opacity-0')}
                aria-hidden
              />
              All clients
            </button>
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
                  aria-selected={client.id === value}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => pick(client.id)}
                >
                  <Check
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      client.id === value ? 'opacity-100' : 'opacity-0',
                    )}
                    aria-hidden
                  />
                  <span className="truncate" title={client.clientName}>
                    {client.clientName}
                  </span>
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
      {selected ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          aria-label="Clear client filter"
          onClick={() => pick(null)}
        >
          <X className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );
}
