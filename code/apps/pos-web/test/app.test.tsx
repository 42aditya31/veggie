import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/app/App';
import { boot } from '@/app/boot';
import { Providers } from '@/app/providers';
import { createQueryClient } from '@/app/query-client';
import { createAppRuntime, type AppRuntime } from '@/app/runtime';
import { isIdle } from '@/app/use-update-watch';
import { parseEnv } from '@/config/env';
import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore } from '@/features/sign-in';

let rt: AppRuntime | undefined;

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
});
afterEach(() => {
  rt?.dispose();
});

describe('pos-web app', () => {
  it('boots a paired counter with a live session to the billing screen', async () => {
    const client = createQueryClient();
    const runtime = createAppRuntime(client);
    rt = runtime;
    render(
      <Providers client={client} runtime={runtime}>
        <App />
      </Providers>,
    );
    await boot(client, runtime);
    expect(await screen.findByRole('button', { name: /Counter 1/ })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Billing' })).toBeInTheDocument();
  });
});

describe('update watch idle rule (05 §B.14)', () => {
  it('is idle on sign-in and on a bare billing screen, not with a popover or the block', () => {
    useUiStore.getState().toSignIn(null);
    expect(isIdle(useUiStore.getState())).toBe(true);
    useUiStore.getState().toBilling();
    expect(isIdle(useUiStore.getState())).toBe(true);
    useUiStore.getState().togglePopover('cashierMenu');
    expect(isIdle(useUiStore.getState())).toBe(false);
    useUiStore.getState().closePopover();
    useUiStore.getState().showConnectivity(0);
    expect(isIdle(useUiStore.getState())).toBe(false);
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
