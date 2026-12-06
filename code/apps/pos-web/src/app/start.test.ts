import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resetUiStore } from '@/features/shell';
import { resetSessionStore } from '@/features/sign-in';
import { resetScaleStore, useScaleStore } from '@/hardware/scale';

import { server } from '../../test/msw-server';
import { createAppRuntime, type AppRuntime } from './runtime';
import { startApp } from './start';

let rt: AppRuntime;

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  resetScaleStore();
  server.use(
    http.get('/api/pos/v1/device', () =>
      HttpResponse.json(
        { error: { code: 'DEVICE_NOT_PAIRED', message: 'x', requestId: 'r' } },
        { status: 401 },
      ),
    ),
  );
  // Chrome on the counter PC: Web Serial with no port granted yet.
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: {
      requestPort: () => Promise.reject(new DOMException('none', 'NotFoundError')),
      getPorts: () => Promise.resolve([]),
      addEventListener: () => undefined,
    },
  });
});
afterEach(() => {
  rt.dispose();
  Reflect.deleteProperty(navigator, 'serial');
});

describe('start-up (05 §B.1, §D.1)', () => {
  it('starts the scale on every start, not only after an outage', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rt = createAppRuntime(qc);
    startApp(qc, rt);
    await expect
      .poll(() => {
        const s = useScaleStore.getState();
        return `${s.kind}:${s.connection}`;
      })
      .toBe('webserial:disconnected');
  });

  it('shows the chosen scale at once, while a slow port lookup is still running', () => {
    Object.defineProperty(navigator, 'serial', {
      configurable: true,
      value: {
        requestPort: () => Promise.reject(new DOMException('none', 'NotFoundError')),
        getPorts: () => new Promise<never>(() => undefined),
        addEventListener: () => undefined,
      },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rt = createAppRuntime(qc);
    startApp(qc, rt);
    const s = useScaleStore.getState();
    expect(`${s.kind}:${s.connection}`).toBe('webserial:connecting');
  });
});
