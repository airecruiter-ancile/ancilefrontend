// Spec: ancilefrontend/.ai-context/specs/save-unchanged-disabled.spec.md — AC1, AC2

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { NotificationTrigger } from '@/types/domain';

import { EditTriggerDialog } from './EditTriggerDialog';

vi.mock('@/features/roles/api', () => ({
  useGetRolesDropdownQuery: () => ({ data: [{ id: 'r1', name: 'Sales' }] }),
}));

const trigger: NotificationTrigger = {
  id: 't1',
  event: 'subscription.upgraded',
  description: 'Subscription upgraded',
  roleIds: ['r1'],
  roleNames: ['Sales'],
  channel: 'inapp',
  enabled: true,
  inAppTitleTemplate: null,
};

function renderDialog() {
  render(<EditTriggerDialog trigger={trigger} open onOpenChange={() => {}} onSave={() => {}} />);
  return screen.getByRole('button', { name: 'Save changes' });
}

describe('EditTriggerDialog — Save disabled until something changes', () => {
  it('opens with Save changes disabled', () => {
    expect(renderDialog()).toBeDisabled();
  });

  it('enables Save after an edit and disables it again when the edit is undone', () => {
    const save = renderDialog();
    const description = screen.getByLabelText('Description');

    fireEvent.change(description, { target: { value: 'Subscription upgraded!' } });
    expect(save).toBeEnabled();

    fireEvent.change(description, { target: { value: 'Subscription upgraded ' } });
    expect(save).toBeDisabled();
  });

  it('enables Save when an empty template gets text', () => {
    const save = renderDialog();
    fireEvent.change(screen.getByLabelText('In-app title template'), {
      target: { value: '{{clientName}} upgraded' },
    });
    expect(save).toBeEnabled();
  });
});
