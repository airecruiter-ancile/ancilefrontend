import type { CompanyOption } from '@/components/CompanySearchInput';

/**
 * A link to the Client Users page with its Company (and optionally Client)
 * filter set — used by the Clients and Companies lists' user counts. The
 * client is its `Client.id` (uuid), the id the page's Client filter uses.
 */
export function clientUsersPath(filter: { companyId: number; companyName: string; clientId?: string }): string {
  const params = new URLSearchParams({
    companyId: String(filter.companyId),
    companyName: filter.companyName,
    ...(filter.clientId && { clientId: filter.clientId }),
  });
  return `/client-users?${params.toString()}`;
}

/**
 * A link to the Clients list filtered to one company — used by the Companies
 * list's client count. `companyUuid` is `Company.id`, the id that list's
 * company filter uses.
 */
export function clientsPath(companyUuid: string): string {
  return `/client-contacts?${new URLSearchParams({ companyId: companyUuid }).toString()}`;
}

/** The Clients list's starting company filter from such a link ('all' when none). */
export function readClientsCompanyFilter(params: URLSearchParams): string {
  return params.get('companyId') || 'all';
}

/** The Client Users page's starting filters from such a link (none when it has no valid company). */
export function readClientUsersFilters(params: URLSearchParams): {
  company: CompanyOption | null;
  clientIds: string[];
} {
  const companyId = Number(params.get('companyId'));
  if (!Number.isInteger(companyId) || companyId <= 0) {
    return { company: null, clientIds: [] };
  }
  const clientId = params.get('clientId');
  return {
    company: { companyId, companyName: params.get('companyName') ?? '' },
    clientIds: clientId ? [clientId] : [],
  };
}
