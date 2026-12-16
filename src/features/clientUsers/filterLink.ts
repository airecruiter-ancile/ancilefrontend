import type { CompanyOption } from '@/components/CompanySearchInput';

/**
 * A link to the Client Users page with its Company and Client filters set —
 * used by the Clients list's Users count. The client is its `Client.id`
 * (uuid), the id the page's Client filter uses.
 */
export function clientUsersPath(filter: { companyId: number; companyName: string; clientId: string }): string {
  const params = new URLSearchParams({
    companyId: String(filter.companyId),
    companyName: filter.companyName,
    clientId: filter.clientId,
  });
  return `/client-users?${params.toString()}`;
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
