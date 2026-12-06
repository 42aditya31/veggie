import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetUiStore, useUiStore } from '@/features/shell';
import { resetSessionStore, useSessionStore } from '@/features/sign-in';

import { server } from '../../test/msw-server';
import { boot } from './boot';
import { createAppRuntime, type AppRuntime } from './runtime';

let qc: QueryClient;
let rt: AppRuntime;

const unauthorized = (code: string, details?: unknown) =>
  HttpResponse.json({ error: { code, message: 'x', requestId: 'r', details } }, { status: 401 });

beforeEach(() => {
  resetUiStore();
  resetSessionStore();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rt = createAppRuntime(qc);
});
afterEach(() => {
  vi.useRealTimers();
  rt.dispose();
});

describe('boot (05 §B.4.4)', () => {
  it('never runs again once another flow has left the boot screen', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let metaCalls = 0;
    server.use(
      http.get('/api/pos/v1/meta', () => {
        metaCalls += 1;
        return HttpResponse.json({
          minClientVersion: '0.0.0',
          serverRelease: 'x',
          serverTime: '2026-12-05T10:00:00.000Z',
        });
      }),
      http.get('/api/pos/v1/device', () => unauthorized('DEVICE_NOT_PAIRED')),
    );
    await boot(qc, rt);
    expect(useUiStore.getState().screen).toEqual({ kind: 'pairing', notice: null });
    // The cashier pairs and signs in; a late boot must not touch the screen.
    useUiStore.getState().toBilling();
    useUiStore.getState().openPayment();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(metaCalls).toBe(1);
    expect(useUiStore.getState().panel).toEqual({ kind: 'payment' });
    vi.useRealTimers();
  });

  it('paired with a live session → billing, live updates started', async () => {
    await boot(qc, rt);
    expect(useUiStore.getState().screen).toEqual({ kind: 'billing' });
    expect(useSessionStore.getState()).toMatchObject({
      status: 'signedIn',
      sessionId: 9412,
      terminalCode: 'POS-01',
    });
    expect(rt.isLive()).toBe(true);
  });

  it('not paired → pairing, no notice, nothing live', async () => {
    server.use(http.get('/api/pos/v1/device', () => unauthorized('DEVICE_NOT_PAIRED')));
    await boot(qc, rt);
    expect(useUiStore.getState().screen).toEqual({ kind: 'pairing', notice: null });
    expect(rt.isLive()).toBe(false);
  });

  it('paired without a session → sign-in without a notice', async () => {
    server.use(http.get('/api/pos/v1/session', () => unauthorized('UNAUTHENTICATED')));
    await boot(qc, rt);
    expect(useUiStore.getState().screen).toEqual({ kind: 'signIn', notice: null });
    expect(useSessionStore.getState()).toMatchObject({
      status: 'signedOut',
      terminalCode: 'POS-01',
    });
  });

  it('a session ended by the back office → sign-in with its pill (05 §C.13)', async () => {
    server.use(
      http.get('/api/pos/v1/session', () =>
        unauthorized('SESSION_ENDED', { reason: 'terminal_locked' }),
      ),
    );
    await boot(qc, rt);
    expect(useUiStore.getState().screen).toEqual({
      kind: 'signIn',
      notice: 'Counter locked from the back office',
    });
  });

  it('no server → the blocking state, still booting', async () => {
    server.use(http.get('/api/pos/v1/meta', () => HttpResponse.error()));
    await boot(qc, rt);
    expect(useUiStore.getState().blocking).toMatchObject({ kind: 'connectivity' });
    expect(useUiStore.getState().screen).toEqual({ kind: 'booting' });
  });

  it('an older app than minClientVersion asks for the update (05 §B.14)', async () => {
    server.use(
      http.get('/api/pos/v1/meta', () =>
        HttpResponse.json({
          minClientVersion: '9999.1.1',
          serverRelease: 'x',
          serverTime: '2026-12-05T10:00:00.000Z',
        }),
      ),
    );
    await boot(qc, rt);
    expect(useUiStore.getState().updateRequired).toBe(true);
  });
});
