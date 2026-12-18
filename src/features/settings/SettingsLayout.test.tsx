import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDateTimeAs } from '@/lib/format';

import { CopyField, SettingsStatusStrip, SettingsTabs } from './SettingsLayout';

// 2026-12-18: Settings reorganised — a status strip, four tabs (Integrations,
// Webhooks, Notifications, General) and copyable URLs.

const dispatch = vi.fn();
let azure: { data?: unknown } = {};
let stripe: { data?: unknown } = {};
let events: { data?: unknown } = {};

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/settings/api', () => ({
  useGetAzureAdConfigQuery: () => azure,
  useGetStripeSettingsQuery: () => stripe,
}));
vi.mock('@/features/billing/api', () => ({
  useGetWebhookEventsQuery: () => events,
}));

describe('SettingsStatusStrip', () => {
  beforeEach(() => {
    azure = { data: { tenantId: 't', clientId: 'c', clientSecretConfigured: true } };
    stripe = { data: { mode: 'live' } };
    events = { data: [{ type: 'invoice.paid', status: 'delivered', receivedAt: '2026-12-18T08:06:00Z' }] };
  });

  it('sign-on, Stripe environment and the latest webhook at a glance', () => {
    render(<SettingsStatusStrip onSelect={vi.fn()} />);

    expect(within(screen.getByRole('button', { name: /Single sign-on/ })).getByText('Connected')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: /Stripe environment/ })).getByText('Live mode')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: /Latest webhook/ })).getByText('Delivered')).toBeInTheDocument();
  });

  it('says what is missing: no SSO secret, test keys, no webhook yet', () => {
    azure = { data: { tenantId: 't', clientId: 'c', clientSecretConfigured: false } };
    stripe = { data: { mode: 'test' } };
    events = { data: [] };
    render(<SettingsStatusStrip onSelect={vi.fn()} />);

    expect(screen.getByText('Not configured')).toBeInTheDocument();
    expect(screen.getByText('Test mode')).toBeInTheDocument();
    expect(screen.getByText('None yet')).toBeInTheDocument();
  });

  it('each item opens its tab', () => {
    const onSelect = vi.fn();
    render(<SettingsStatusStrip onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: /Latest webhook/ }));
    fireEvent.click(screen.getByRole('button', { name: /Stripe environment/ }));

    expect(onSelect).toHaveBeenNthCalledWith(1, 'webhooks');
    expect(onSelect).toHaveBeenNthCalledWith(2, 'integrations');
  });
});

describe('SettingsTabs', () => {
  it('four tabs, the current one selected; picking one reports it', () => {
    const onChange = vi.fn();
    render(<SettingsTabs value="integrations" onChange={onChange} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(screen.getByRole('tab', { name: /Webhooks/ })).toHaveTextContent('Endpoints and deliveries');

    fireEvent.click(screen.getByRole('tab', { name: /Notifications/ }));
    expect(onChange).toHaveBeenCalledWith('notifications');
  });
});

describe('CopyField', () => {
  it('copies the value and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CopyField value="https://uat.bm-api.example.com/api/v1/auth/callback" label="Redirect URI" />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy Redirect URI' }));

    expect(writeText).toHaveBeenCalledWith('https://uat.bm-api.example.com/api/v1/auth/callback');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument());
  });
});

describe('formatDateTimeAs', () => {
  it('formats with the given (unsaved) formats — for the preview', () => {
    const at = new Date(2026, 11, 18, 8, 6);
    expect(formatDateTimeAs(at, 'MM_DD_YYYY', 'H12')).toBe('12-18-2026 8:06 AM');
    expect(formatDateTimeAs(at, 'YYYY_MM_DD', 'H24')).toBe('2026-12-18 08:06');
    expect(formatDateTimeAs(at, 'DD_MM_YYYY', 'OFF')).toBe('18-12-2026');
  });
});
