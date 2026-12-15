// Spec: ancilefrontend/.ai-context/specs/save-unchanged-disabled.spec.md — AC1, AC2, AC4
// The reported screen: Edit staff member's "Save changes" was enabled with
// nothing changed.

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';

import { authReducer } from '@/features/auth/authSlice';
import { toastReducer } from '@/features/ui/toastSlice';
import type { StaffUser } from '@/types/domain';

import { StaffFormDialog } from './StaffFormDialog';

vi.mock('@/features/roles/api', () => ({
  useGetRolesDropdownQuery: () => ({
    isLoading: false,
    data: [
      { id: 'r1', name: 'Product Manager' },
      { id: 'r2', name: 'Sales' },
    ],
  }),
}));

vi.mock('@/features/clients/directoryApi', () => ({
  useGetDirectoryClientsDropdownQuery: () => ({
    isLoading: false,
    data: [
      { id: 'c1', clientName: 'Ajay Pandey' },
      { id: 'c2', clientName: 'David Wilson' },
    ],
  }),
}));

vi.mock('@/features/staff/api', () => ({
  useUpsertStaffMutation: () => [vi.fn(), { isLoading: false }],
}));

const staff: StaffUser = {
  id: 'staff-1',
  fullName: 'Int Test',
  email: 'inttest@ancile.services',
  department: 'Operations',
  roles: ['Product Manager'],
  azureAd: 'pending',
  azureAdLabel: 'Pending',
  status: 'active',
  assignedClientIds: [],
};

function renderDialog(member: StaffUser | null) {
  const store = configureStore({ reducer: { auth: authReducer, toast: toastReducer } });
  render(
    <Provider store={store}>
      <StaffFormDialog staff={member} open onOpenChange={() => {}} />
    </Provider>,
  );
}

describe('StaffFormDialog — Save disabled until something changes', () => {
  it('opens an existing staff member with Save changes disabled', () => {
    renderDialog(staff);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('enables Save after an edit and disables it again when the edit is undone', () => {
    renderDialog(staff);
    const save = screen.getByRole('button', { name: 'Save changes' });
    const name = screen.getByLabelText('Full name');

    fireEvent.change(name, { target: { value: 'Int Test Renamed' } });
    expect(save).toBeEnabled();

    fireEvent.change(name, { target: { value: 'Int Test' } });
    expect(save).toBeDisabled();
  });

  it('enables Save for a change of letter case only (Int Test → INT TEST)', () => {
    renderDialog(staff);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'INT TEST' } });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('treats ticking and unticking a client as no change', () => {
    renderDialog({ ...staff, assignedClientIds: ['c2'] });
    const save = screen.getByRole('button', { name: 'Save changes' });

    fireEvent.click(screen.getByLabelText('Ajay Pandey'));
    expect(save).toBeEnabled();

    fireEvent.click(screen.getByLabelText('Ajay Pandey'));
    expect(save).toBeDisabled();
  });

  it('enables Save when a different role is picked', () => {
    renderDialog(staff);
    fireEvent.click(screen.getByLabelText('Sales'));
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('leaves Add staff enabled — create forms are not affected', () => {
    renderDialog(null);
    expect(screen.getByRole('button', { name: 'Add staff' })).toBeEnabled();
  });
});
