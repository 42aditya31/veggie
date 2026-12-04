import { login, logout, me } from '@vp/admin-contracts';
import { authFixtures } from '@vp/admin-contracts/fixtures';
import { defineEndpoint } from '@vp/api-core';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { server } from '../../../test/msw-server';
import { ApiError, isApiError } from './api-error';
import { apiRequest } from './client';

const ME = '/api/admin/v1/auth/me';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const updateThing = defineEndpoint({
  method: 'PUT',
  path: '/api/admin/v1/things/{id}',
  request: { body: z.object({ name: z.string() }) },
  response: { 200: z.object({ ok: z.literal(true) }) },
  errors: [],
  auth: 'session',
});

const listThings = defineEndpoint({
  method: 'GET',
  path: '/api/admin/v1/things',
  response: { 200: z.object({ items: z.array(z.string()) }) },
  errors: [],
  auth: 'session',
});

const captured = (): { headers: Headers; url: URL; body: unknown }[] => {
  const seen: { headers: Headers; url: URL; body: unknown }[] = [];
  server.events.on('request:start', ({ request }) => {
    void request
      .clone()
      .text()
      .then((text) =>
        seen.push({
          headers: request.headers,
          url: new URL(request.url),
          body: text ? JSON.parse(text) : undefined,
        }),
      );
  });
  return seen;
};

afterEach(() => {
  server.events.removeAllListeners();
  vi.restoreAllMocks();
});

const rejectionOf = async (p: Promise<unknown>): Promise<unknown> =>
  p.then(
    () => undefined,
    (e: unknown) => e,
  );

describe('apiRequest (03 B.10.1)', () => {
  it('GETs the descriptor path under VITE_API_BASE and parses the 200 body', async () => {
    const seen = captured();
    server.use(http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)));
    await expect(apiRequest(me)).resolves.toEqual(authFixtures.ownerMe);
    await vi.waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.url.pathname).toBe(ME);
  });

  it('sends X-Request-Id on every request and X-VP-Client only on writes', async () => {
    const seen = captured();
    server.use(
      http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)),
      http.post('/api/admin/v1/auth/logout', () => new HttpResponse(null, { status: 204 })),
    );
    await apiRequest(me);
    await apiRequest(logout);
    await vi.waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    const [get, post] = seen;
    expect(get?.headers.get('x-request-id')).toMatch(UUID);
    expect(post?.headers.get('x-request-id')).toMatch(UUID);
    expect(get?.headers.get('x-request-id')).not.toBe(post?.headers.get('x-request-id'));
    expect(get?.headers.get('x-vp-client')).toBeNull();
    expect(post?.headers.get('x-vp-client')).toBe('admin-web@dev');
    expect(get?.headers.get('accept')).toBe('application/json');
  });

  it('resolves undefined for a 204', async () => {
    server.use(
      http.post('/api/admin/v1/auth/logout', () => new HttpResponse(null, { status: 204 })),
    );
    await expect(apiRequest(logout)).resolves.toBeUndefined();
  });

  it('sends a JSON body, encoded params, Idempotency-Key and If-Match', async () => {
    const seen = captured();
    server.use(http.put('/api/admin/v1/things/:id', () => HttpResponse.json({ ok: true })));
    await apiRequest(updateThing, {
      params: { id: 'a/b' },
      body: { name: 'Tomato' },
      idempotencyKey: 'key-1',
      ifMatch: 7,
    });
    await vi.waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const req = seen[0];
    expect(req?.url.pathname).toBe('/api/admin/v1/things/a%2Fb');
    expect(req?.headers.get('content-type')).toBe('application/json');
    expect(req?.body).toEqual({ name: 'Tomato' });
    expect(req?.headers.get('idempotency-key')).toBe('key-1');
    expect(req?.headers.get('if-match')).toBe('"7"');
  });

  it('repeats array query keys and drops undefined values (13 §4)', async () => {
    const seen = captured();
    server.use(http.get('/api/admin/v1/things', () => HttpResponse.json({ items: [] })));
    await apiRequest(listThings, {
      query: { status: ['edited', 'voided'], q: undefined, page: 2, all: true },
    });
    await vi.waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.url.search).toBe('?status=edited&status=voided&page=2&all=true');
  });

  it('sends the session cookie same-origin and never an Authorization header', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    server.use(http.get(ME, () => HttpResponse.json(authFixtures.ownerMe)));
    await apiRequest(me);
    const init = spy.mock.calls[0]?.[1];
    expect(init?.credentials).toBe('same-origin');
    expect(new Headers(init?.headers).has('authorization')).toBe(false);
  });

  it('turns an error envelope into an ApiError', async () => {
    server.use(
      http.post('/api/admin/v1/auth/login', () =>
        HttpResponse.json(authFixtures.invalidCredentials, { status: 401 }),
      ),
    );
    const err = await rejectionOf(
      apiRequest(login, { body: { mobile: '9820012345', pin: '000000' } }),
    );
    expect(isApiError(err)).toBe(true);
    expect(err).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Wrong mobile number or PIN. Try again.',
      requestId: '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10',
    });
  });

  it('keeps details and reads Retry-After', async () => {
    server.use(
      http.post('/api/admin/v1/auth/login', () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'r-1' } },
          { status: 429, headers: { 'Retry-After': '30' } },
        ),
      ),
    );
    const err = await rejectionOf(
      apiRequest(login, { body: { mobile: '9820012345', pin: '000000' } }),
    );
    expect(err).toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 30 });

    server.use(
      http.post('/api/admin/v1/auth/login', () =>
        HttpResponse.json(authFixtures.locked, { status: 423 }),
      ),
    );
    const locked = await rejectionOf(
      apiRequest(login, { body: { mobile: '9820012345', pin: '000000' } }),
    );
    expect(locked).toMatchObject({
      code: 'LOCKED',
      details: { until: '2026-11-30T08:15:00.000Z' },
      retryAfterSeconds: null,
    });
  });

  it('maps an unparsable error body to INTERNAL', async () => {
    server.use(http.get(ME, () => new HttpResponse('<html>Bad gateway</html>', { status: 502 })));
    const err = await rejectionOf(apiRequest(me));
    expect(err).toMatchObject({
      status: 502,
      code: 'INTERNAL',
      message: 'Something went wrong. Try again.',
      requestId: null,
    });
  });

  it('maps a failed fetch to NETWORK', async () => {
    server.use(http.get(ME, () => HttpResponse.error()));
    const err = await rejectionOf(apiRequest(me));
    expect(err).toMatchObject({
      status: 0,
      code: 'NETWORK',
      message: 'No connection. Check the internet and try again.',
    });
  });

  it('rethrows an abort as-is', async () => {
    server.use(
      http.get(ME, async () => {
        await new Promise((r) => setTimeout(r, 50));
        return HttpResponse.json(authFixtures.ownerMe);
      }),
    );
    const controller = new AbortController();
    const pending = rejectionOf(apiRequest(me, { signal: controller.signal }));
    controller.abort();
    const err = await pending;
    expect(err).not.toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ name: 'AbortError' });
  });

  it('reports a 200 body that breaks the contract as CONTRACT_MISMATCH', async () => {
    server.use(
      http.get(ME, () =>
        HttpResponse.json({ user: { id: 'x' } }, { headers: { 'X-Request-Id': 'srv-1' } }),
      ),
    );
    const err = await rejectionOf(apiRequest(me));
    expect(err).toMatchObject({
      code: 'CONTRACT_MISMATCH',
      message: 'Something went wrong. Try again.',
    });
  });
});
