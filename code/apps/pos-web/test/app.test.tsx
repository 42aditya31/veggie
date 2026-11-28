import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { App } from '@/app/App';
import { Providers } from '@/app/providers';
import { createQueryClient } from '@/app/query-client';
import { parseEnv } from '@/config/env';

describe('pos-web shell', () => {
  it('renders inside the providers', () => {
    render(
      <Providers client={createQueryClient()}>
        <App />
      </Providers>,
    );
    expect(screen.getByRole('heading', { name: 'Veggie Point POS' })).toBeInTheDocument();
  });
});

describe('pos-web environment', () => {
  it('applies defaults', () => {
    expect(parseEnv({})).toEqual({
      VITE_API_BASE: '/api/pos/v1',
      VITE_GLITCHTIP_DSN: '',
      VITE_RELEASE: 'pos-web@dev',
      VITE_API_MOCKS: false,
      VITE_ENABLE_DEMO_SCALE: false,
    });
  });

  it('rejects invalid values with a readable message', () => {
    expect(() => parseEnv({ VITE_API_BASE: 'api', VITE_GLITCHTIP_DSN: 'not a url' })).toThrow(
      /VITE_API_BASE[\s\S]*VITE_GLITCHTIP_DSN/,
    );
  });
});
