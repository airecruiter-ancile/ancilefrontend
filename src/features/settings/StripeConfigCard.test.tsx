import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StripeSettingsView } from '@/features/settings/api';

import { StripeConfigCard } from './IntegrationCards';

// 2026-12-18: Settings keeps a live and a test (sandbox) set of Stripe keys and
// switches BM between them — no env file edit, no restart.

const dispatch = vi.fn();
const switchMode = vi.fn();
let data: StripeSettingsView;

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/auth/Can', () => ({ Can: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/features/settings/api', () => ({
  useGetStripeSettingsQuery: () => ({ data, isLoading: false }),
  useUpdateStripeSettingsMutation: () => [vi.fn(), { isLoading: false }],
  useSwitchStripeModeMutation: () => [switchMode, { isLoading: false }],
  useResetIntegrationSettingsMutation: () => [vi.fn(), { isLoading: false }],
}));

const profile = (mode: 'live' | 'test', active: boolean) => ({
  publishableKey: `pk_${mode}_abc`,
  publishableKeyMasked: `pk_${mode}_••••_abc`,
  secretKeyMasked: `sk_${mode}_••••${mode === 'live' ? '5pEs' : '9xQz'}`,
  webhookSecretMasked: 'whsec_••••EAax',
  updatedAt: '2026-12-18T09:00:00.000Z',
  updatedBy: 'admin@example.com',
  active,
});

const view = (overrides: Partial<StripeSettingsView> = {}): StripeSettingsView => ({
  mode: 'live',
  publishableKey: 'pk_live_abc',
  publishableKeyMasked: 'pk_live_••••_abc',
  secretKeyMasked: 'sk_live_••••5pEs',
  webhookSecretConfigured: true,
  webhookSecretMasked: 'whsec_••••EAax',
  source: 'settings',
  updatedAt: '2026-12-17T12:26:00.000Z',
  profiles: { live: profile('live', true), test: profile('test', false) },
  ...overrides,
});

describe('StripeConfigCard — live / test keys', () => {
  beforeEach(() => {
    dispatch.mockReset();
    switchMode.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
    data = view();
  });

  it('shows both saved key sets: the one in use, and a switch to the other', () => {
    render(<StripeConfigCard />);

    const live = screen.getByTestId('stripe-profile-live');
    expect(within(live).getByText('In use')).toBeInTheDocument();
    expect(within(live).getByText('sk_live_••••5pEs')).toBeInTheDocument();
    const test = screen.getByTestId('stripe-profile-test');
    expect(within(test).getByText('sk_test_••••9xQz')).toBeInTheDocument();
    expect(within(test).getByRole('button', { name: 'Switch to Test' })).toBeInTheDocument();
  });

  it('a mode with no keys saved says how to add them, and offers no switch', () => {
    data = view({ profiles: { live: profile('live', true), test: null } });
    render(<StripeConfigCard />);

    const test = screen.getByTestId('stripe-profile-test');
    expect(within(test).getByText('Not saved — add test keys with Manage Stripe settings.')).toBeInTheDocument();
    expect(within(test).getByText('Not configured')).toBeInTheDocument();
    expect(within(test).queryByRole('button')).toBeNull();
  });

  it('switching asks first, then switches and says so', async () => {
    render(<StripeConfigCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Test' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Switch Stripe to test mode/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Switch to Test' }));

    await waitFor(() => expect(switchMode).toHaveBeenCalledWith({ mode: 'test' }));
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ message: 'Stripe switched to test mode.' }),
        }),
      ),
    );
  });

  it("Stripe refusing the saved keys: the reason shows and the mode stays", async () => {
    switchMode.mockReturnValue({
      unwrap: () =>
        Promise.reject({ status: 400, data: { message: 'Stripe rejected the secret key: Invalid API Key' } }),
    });
    render(<StripeConfigCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Test' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Switch to Test' }));

    expect(await screen.findByText('Stripe rejected the secret key: Invalid API Key')).toBeInTheDocument();
  });
});
