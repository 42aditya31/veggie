import { getMeta, getSession, pairDevice } from '@vp/pos-contracts';
import { deviceFixtures } from '@vp/pos-contracts/fixtures';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { ApiError } from './api-error';
import { setAuthHandlers } from './auth-router';
import { request } from './client';

const meta = {
  minClientVersion: '2026.12.1',
  serverRelease: 'pos-api@1',
  serverTime: '2026-12-05T10:00:00.000Z',
};

afterEach(() => {
  vi.useRealTimers();
  setAuthHandlers(null);
});

describe('request (05 §B.7.1)', () => {
  it('calls VITE_API_BASE + the contract path and parses the answer', async () => {
    let seen: Request | undefined;
    server.use(
      http.get('/api/pos/v1/meta', ({ request: req }) => {
        seen = req;
        return HttpResponse.json(meta);
      }),
    );
    await expect(request(getMeta)).resolves.toEqual(meta);
    expect(seen?.headers.get('X-VP-Client')).toMatch(/^pos-web@\S+$/);
    expect(seen?.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(seen?.headers.get('Accept')).toBe('application/json');
  });

  it('sends the body as JSON', async () => {
    let body: unknown;
    server.use(
      http.post('/api/pos/v1/device/pairing', async ({ request: req }) => {
        body = await req.json();
        return HttpResponse.json(deviceFixtures.pairResponse, { status: 201 });
      }),
    );
    await request(pairDevice, { body: { pairingCode: 'K7QM3XTP' } });
    expect(body).toEqual({ pairingCode: 'K7QM3XTP' });
  });

  it('turns the error envelope into an ApiError with the server message', async () => {
    server.use(
      http.post('/api/pos/v1/device/pairing', () =>
        HttpResponse.json(
          {
            error: {
              code: 'PAIRING_CODE_INVALID',
              message: 'This code is wrong or has expired. Ask for a new code.',
              requestId: 'r1',
            },
          },
          { status: 422 },
        ),
      ),
    );
    const error = await request(pairDevice, { body: { pairingCode: 'K7QM3XTP' } }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: 'PAIRING_CODE_INVALID',
      requestId: 'r1',
      message: 'This code is wrong or has expired. Ask for a new code.',
    });
  });

  it('turns a non-JSON error page into INTERNAL with the generic copy', async () => {
    server.use(
      http.get(
        '/api/pos/v1/meta',
        () => new HttpResponse('<html>Bad gateway</html>', { status: 502 }),
      ),
    );
    await expect(request(getMeta)).rejects.toMatchObject({
      status: 502,
      code: 'INTERNAL',
      message: 'Something went wrong. Try again.',
    });
  });

  it('rejects an answer that does not match the contract as BAD_RESPONSE', async () => {
    server.use(http.get('/api/pos/v1/meta', () => HttpResponse.json({ minClientVersion: 3 })));
    await expect(request(getMeta)).rejects.toMatchObject({
      code: 'BAD_RESPONSE',
      message: 'Something went wrong. Try again.',
    });
  });

  it('reports a failed connection as NETWORK', async () => {
    server.use(http.get('/api/pos/v1/meta', () => HttpResponse.error()));
    await expect(request(getMeta)).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
  });

  it('gives up after the timeout as TIMEOUT', async () => {
    server.use(http.get('/api/pos/v1/meta', () => new Promise<never>(() => undefined)));
    await expect(request(getMeta, { timeoutMs: 30 })).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('reports a caller abort as ABORTED', async () => {
    server.use(http.get('/api/pos/v1/meta', () => new Promise<never>(() => undefined)));
    const controller = new AbortController();
    const pending = request(getMeta, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('refuses to send a body the contract would reject (dev and test builds)', async () => {
    await expect(request(pairDevice, { body: { pairingCode: 'nope' } })).rejects.toThrow();
  });
});

describe('auth routing (05 §B.9)', () => {
  it('sends SESSION_ENDED with its reason to the router, then throws', async () => {
    const ended = vi.fn();
    setAuthHandlers({ ended, unpaired: vi.fn(), unauthenticated: vi.fn() });
    server.use(
      http.get('/api/pos/v1/session', () =>
        HttpResponse.json(
          {
            error: {
              code: 'SESSION_ENDED',
              message: 'Counter locked from the back office',
              requestId: 'r',
              details: { reason: 'terminal_locked' },
            },
          },
          { status: 401 },
        ),
      ),
    );
    await expect(request(getSession)).rejects.toMatchObject({ code: 'SESSION_ENDED' });
    expect(ended).toHaveBeenCalledWith('terminal_locked');
  });

  it('sends DEVICE_NOT_PAIRED and UNAUTHENTICATED to the router', async () => {
    const unpaired = vi.fn();
    const unauthenticated = vi.fn();
    setAuthHandlers({ ended: vi.fn(), unpaired, unauthenticated });
    server.use(
      http.get('/api/pos/v1/session', () =>
        HttpResponse.json(
          { error: { code: 'DEVICE_NOT_PAIRED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    await expect(request(getSession)).rejects.toMatchObject({ code: 'DEVICE_NOT_PAIRED' });
    server.use(
      http.get('/api/pos/v1/session', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHENTICATED', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    await expect(request(getSession)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(unpaired).toHaveBeenCalledTimes(1);
    expect(unauthenticated).toHaveBeenCalledTimes(1);
  });
});
