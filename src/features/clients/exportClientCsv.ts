import { formatDate } from '@/lib/format';
import type { Client, ClientUser, Subscription } from '@/types/domain';

function cell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function rows(lines: (string | number | null | undefined)[][]): string {
  return lines.map((line) => line.map(cell).join(',')).join('\r\n');
}

/**
 * The client detail page's Export: one CSV with the client's details, its
 * users and its subscriptions, as the page shows them.
 */
export function exportClientCsv(
  client: Client,
  clientUsers: ClientUser[],
  subscriptions: Subscription[],
): void {
  const sections = [
    rows([
      ['Client'],
      ['Client name', client.clientName ?? client.name],
      ['Client code', client.clientCode],
      ['Status', client.status],
      ['Registration', client.registrationSource],
      ['Account owner', client.contactName],
      ['Owner email', client.contactEmail],
      ['Created', formatDate(client.createdAt)],
    ]),
    rows([
      ['Users'],
      ['Name', 'Email', 'Status', 'Invited', 'Activated'],
      ...clientUsers.map((user) => [
        user.fullName,
        user.email,
        user.status,
        user.invitedAt ? formatDate(user.invitedAt) : '',
        user.activatedAt ? formatDate(user.activatedAt) : '',
      ]),
    ]),
    rows([
      ['Subscriptions'],
      ['Subscription', 'Plan', 'Package category', 'Amount', 'Cycle', 'Status', 'Next billing'],
      ...subscriptions.map((sub) => [
        `SUB-${sub.subscriptionId}`,
        sub.planName,
        sub.packageCategoryName,
        sub.amount,
        sub.billingCycle,
        sub.status,
        sub.nextBillingDate ? formatDate(sub.nextBillingDate) : '',
      ]),
    ]),
  ];
  const blob = new Blob([sections.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `client-${client.clientCode ?? client.id}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
