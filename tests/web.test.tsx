// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../apps/web/src/context/AuthContext';
import { ToastProvider } from '../apps/web/src/context/ToastContext';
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
  });

  it('renders AuthPage with Demo Mode option', () => {
    render(
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter>
            <AuthPage />
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    );
    expect(screen.getByText(/Continue in Demo Mode/i)).toBeInTheDocument();
  });
});
