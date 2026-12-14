/**
 * Internal onboarding, Company step (2026-12-14, explicit user decision): a
 * company that already has clients gets new subscriptions only through one
 * of those clients — "Use an existing client" is required, no new client is
 * added under it here, and Payment then only offers that client's payment
 * method on file. A company with no clients yet still gets a new client.
 */
export function mustPickExistingClient({
  companySelected,
  clientsLoading,
  clientCount,
}: {
  companySelected: boolean;
  /** While the company's clients load, nothing can be submitted yet. */
  clientsLoading: boolean;
  clientCount: number;
}): boolean {
  return companySelected && (clientsLoading || clientCount > 0);
}

/** Whether the client part of the Company step lets Next / Save Draft through. */
export function clientChoiceComplete({
  mustPick,
  existingClientId,
}: {
  mustPick: boolean;
  existingClientId: string | undefined;
}): boolean {
  return !mustPick || existingClientId !== undefined;
}
