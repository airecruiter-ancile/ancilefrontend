// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "Idle timeout warning"

import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { authReducer } from '@/features/auth/authSlice';
import { toastReducer } from '@/features/ui/toastSlice';

import LoginPage from './LoginPage';

function SearchProbe() {
  return <p data-testid="search">{useLocation().search}</p>;
}

function renderLogin(path: string) {
  const store = configureStore({ reducer: { auth: authReducer, toast: toastReducer } });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/login"
            element={
              <>
                <LoginPage />
                <SearchProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('LoginPage — why the last session ended', () => {
  it('explains a sign-out after inactivity, and drops the reason from the URL', () => {
    renderLogin('/login?session=idle');

    expect(screen.getByRole('status')).toHaveTextContent(
      'You were signed out after a period of inactivity. Sign in again to continue.',
    );
    expect(screen.getByTestId('search')).toHaveTextContent('');
  });

  it('explains a session that ended for another reason', () => {
    renderLogin('/login?session=expired');

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your session has ended. Sign in again to continue.',
    );
  });

  it('shows nothing on a plain visit, or for an unknown reason', () => {
    renderLogin('/login?session=whatever');

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps other parameters, such as the client-portal link', () => {
    renderLogin('/login?portal=client&session=idle');

    expect(screen.getByTestId('search')).toHaveTextContent('?portal=client');
  });
});

describe('LoginPage — layout', () => {
  it('asks the visitor to pick an account type, Staff first', () => {
    renderLogin('/login');

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByText('Choose your account type to sign in.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Staff' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'User' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in with Microsoft' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Register your company' })).toHaveAttribute('href', '/register');
  });

  it('shows only the user sign-in on the client-portal link', () => {
    renderLogin('/login?portal=client');

    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('Sign in to your account.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute(
      'href',
      '/set-password',
    );
  });
});
