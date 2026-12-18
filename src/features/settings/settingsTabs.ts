/** Settings' sections — each its own tab, kept in the URL (`?tab=`). */
export const SETTINGS_TABS = ['integrations', 'webhooks', 'notifications', 'general'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const SETTINGS_TAB_META: Record<SettingsTab, { title: string; description: string }> = {
  integrations: { title: 'Integrations', description: 'SSO, Stripe, SMTP and recruiting' },
  webhooks: { title: 'Webhooks', description: 'Endpoints and deliveries' },
  notifications: { title: 'Notifications', description: 'Error alert emails' },
  general: { title: 'General', description: 'Defaults and workspace visibility' },
};

export function isSettingsTab(value: string | null): value is SettingsTab {
  return (SETTINGS_TABS as readonly string[]).includes(value ?? '');
}
