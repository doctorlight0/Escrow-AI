// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../apps/web/src/context/AuthContext';
import { ToastProvider } from '../apps/web/src/context/ToastContext';
import { WalletProvider } from '../apps/web/src/context/WalletContext';
import LandingPage from '../apps/web/src/pages/LandingPage';
import AuthPage from '../apps/web/src/pages/AuthPage';

beforeAll(() => {
  if (typeof globalThis.IntersectionObserver === 'undefined') {
    globalThis.IntersectionObserver = class IntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof globalThis.IntersectionObserver;
  }
});

describe('EscrowAI Frontend Pages', () => {
  it('renders LandingPage hero and builder sections', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Build on Stellar\./i)).toBeInTheDocument();
    expect(screen.getByText(/Soroban Smart Contract Builder/i)).toBeInTheDocument();
    expect(screen.getByText(/Stellar Plugin Builder/i)).toBeInTheDocument();
    expect(screen.getAllByText(/SEP-10/i).length).toBeGreaterThan(0);
  });

  it('renders a wallet-only AuthPage with no email, password, OAuth or demo sign-in controls', () => {
    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <WalletProvider>
            <ToastProvider>
              <AuthPage />
            </ToastProvider>
          </WalletProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(/Continue with Stellar Wallet/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Connect your Stellar wallet/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SEP-10/i).length).toBeGreaterThan(0);

    // No form inputs or email/password/OAuth/demo alternatives remain.
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(container.querySelectorAll('form')).toHaveLength(0);
    expect(container.textContent ?? '').not.toMatch(/email/i);
    expect(container.textContent ?? '').not.toMatch(/password/i);
    expect(container.textContent ?? '').not.toMatch(/gmail|google/i);
    expect(container.textContent ?? '').not.toMatch(/demo/i);
    expect(container.textContent ?? '').not.toMatch(/forgot|recover/i);
  });
});
