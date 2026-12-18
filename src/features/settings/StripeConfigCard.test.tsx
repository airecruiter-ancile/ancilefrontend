import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StripeSettingsView } from '@/features/settings/api';

import { StripeConfigCard } from './IntegrationCards';

// 2026-12-18: Settings keeps a live and a test (sandbox) set of Stripe keys.
// Each row has its own Add / Edit keys, and a checkbox picks which set BM uses
// — no env file edit, no restart.

const dispatch = vi.fn();
const switchMode = vi.fn();
const update = vi.fn();
let data: StripeSettingsView;

vi.mock('@/app/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('@/features/auth/Can', () => ({ Can: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/features/settings/api', () => ({
  useGetStripeSettingsQuery: () => ({ data, isLoading: false }),
  useUpdateStripeSettingsMutation: () => [update, { isLoading: false }],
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

const ok = () => ({ unwrap: () => Promise.resolve({}) });

describe('StripeConfigCard — live / test keys', () => {
  beforeEach(() => {
    dispatch.mockReset();
    switchMode.mockReset().mockReturnValue(ok());
    update.mockReset().mockReturnValue(ok());
    data = view();
  });

  it('a checkbox per set: the one in use is ticked; each set shows its key', () => {
    render(<StripeConfigCard />);

    expect(screen.getByRole('checkbox', { name: 'Use Live keys' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Use Test (sandbox) keys' })).not.toBeChecked();
    expect(within(screen.getByTestId('stripe-profile-live')).getByText('In use')).toBeInTheDocument();
    expect(within(screen.getByTestId('stripe-profile-test')).getByText('sk_test_••••9xQz')).toBeInTheDocument();
  });

  it('ticking the other set asks first, then switches and says so', async () => {
    render(<StripeConfigCard />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Use Test (sandbox) keys' }));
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

  it('Stripe refusing the saved keys: the reason shows and the mode stays', async () => {
    switchMode.mockReturnValue({
      unwrap: () =>
        Promise.reject({ status: 400, data: { message: 'Stripe rejected the secret key: Invalid API Key' } }),
    });
    render(<StripeConfigCard />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Use Test (sandbox) keys' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Switch to Test' }));

    expect(await screen.findByText('Stripe rejected the secret key: Invalid API Key')).toBeInTheDocument();
  });

  describe('test keys not saved yet', () => {
    beforeEach(() => {
      data = view({ profiles: { live: profile('live', true), test: null } });
    });

    it("can't be ticked; offers Add test keys", () => {
      render(<StripeConfigCard />);

      expect(screen.getByRole('checkbox', { name: 'Use Test (sandbox) keys' })).toBeDisabled();
      expect(within(screen.getByTestId('stripe-profile-test')).getByText('Not configured')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Add test keys' })).toBeInTheDocument();
    });

    it('Add test keys: an empty test form, all three required, saved as given', async () => {
      render(<StripeConfigCard />);

      fireEvent.click(screen.getByRole('button', { name: 'Add test keys' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Test (sandbox) Stripe keys')).toBeInTheDocument();
      const publishable = within(dialog).getByLabelText('Publishable key');
      expect(publishable).toHaveValue('');
      expect(within(dialog).getByLabelText('Secret key')).toBeRequired();
      expect(within(dialog).getByLabelText('Webhook signing secret')).toBeRequired();

      fireEvent.change(publishable, { target: { value: 'pk_test_new' } });
      fireEvent.change(within(dialog).getByLabelText('Secret key'), { target: { value: 'sk_test_new' } });
      fireEvent.change(within(dialog).getByLabelText('Webhook signing secret'), {
        target: { value: 'whsec_new' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Test & save' }));

      await waitFor(() =>
        expect(update).toHaveBeenCalledWith({
          publishableKey: 'pk_test_new',
          secretKey: 'sk_test_new',
          webhookSecret: 'whsec_new',
        }),
      );
    });

    it('live keys in the Test form are refused before anything is sent', () => {
      render(<StripeConfigCard />);

      fireEvent.click(screen.getByRole('button', { name: 'Add test keys' }));
      const dialog = screen.getByRole('dialog');
      fireEvent.change(within(dialog).getByLabelText('Publishable key'), { target: { value: 'pk_live_oops' } });
      fireEvent.change(within(dialog).getByLabelText('Secret key'), { target: { value: 'sk_live_oops' } });
      fireEvent.change(within(dialog).getByLabelText('Webhook signing secret'), { target: { value: 'whsec_x' } });

      expect(within(dialog).getByText(/These are live keys/)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Test & save' })).toBeDisabled();
      expect(update).not.toHaveBeenCalled();
    });
  });

  it('Edit test keys: the saved publishable key prefilled, secrets kept when left empty', async () => {
    render(<StripeConfigCard />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit test keys' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Publishable key')).toHaveValue('pk_test_abc');
    expect(within(dialog).getByLabelText('Secret key')).not.toBeRequired();

    fireEvent.change(within(dialog).getByLabelText('Publishable key'), { target: { value: 'pk_test_rotated' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Test & save' }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        publishableKey: 'pk_test_rotated',
        secretKey: '',
        webhookSecret: '',
      }),
    );
  });
});
