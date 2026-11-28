import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { parseEnv } from '@/config/env';

import { renderApp } from './render';

describe('admin-web shell', () => {
  it('renders the start page through the router and providers', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Veggie Point Admin' })).toBeInTheDocument();
  });

  it('renders the not-found page for unknown paths', async () => {
    renderApp('/no-such-page');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('admin-web environment', () => {
  it('applies defaults', () => {
    expect(parseEnv({})).toEqual({
      VITE_API_BASE: '/api/admin/v1',
      VITE_GLITCHTIP_DSN: '',
      VITE_RELEASE: 'admin-web@dev',
      VITE_API_MOCKS: false,
    });
  });

  it('rejects invalid values with a readable message', () => {
    expect(() => parseEnv({ VITE_API_BASE: '/api/pos/v1', VITE_API_MOCKS: 'yes' })).toThrow(
      /VITE_API_BASE[\s\S]*VITE_API_MOCKS/,
    );
  });
});
