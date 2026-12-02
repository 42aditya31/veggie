import { captureException, init } from '@sentry/node';
import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { captureError, initGlitchTip, registerErrorHandling } from '../src';

vi.mock('@sentry/node', () => ({ captureException: vi.fn(), init: vi.fn() }));

beforeEach(() => {
  vi.mocked(captureException).mockClear();
  vi.mocked(init).mockClear();
});

const reports = () => vi.mocked(captureException).mock.calls.map(([, hint]) => hint);

describe('what an error report carries (02 §8.2, 04 §F.6)', () => {
  it('names the request, the route pattern and who was signed in, by id and role', async () => {
    const app = Fastify();
    registerErrorHandling(app, { actorOf: () => ({ id: 7, role: 'manager' }) });
    app.get('/things/:id', () => {
      throw new Error('boom');
    });

    const res = await app.inject('/things/42');
    await app.close();

    expect(res.statusCode).toBe(500);
    expect(reports()).toEqual([
      {
        tags: { request_id: 'req-1', route: '/things/:id', actor_id: 7, actor_role: 'manager' },
      },
    ]);
  });

  it('has no actor without a session', async () => {
    const app = Fastify();
    registerErrorHandling(app, { actorOf: () => null });
    app.get('/things', () => {
      throw new Error('boom');
    });

    await app.inject('/things');
    await app.close();

    expect(reports()).toEqual([{ tags: { request_id: 'req-1', route: '/things' } }]);
  });

  it('is not made for a refused request', async () => {
    const app = Fastify();
    registerErrorHandling(app);

    await app.inject('/nothing-here');
    await app.close();

    expect(reports()).toEqual([]);
  });

  it('names a background job by its name', () => {
    captureError(new Error('disk full'), { job: 'orphan-files' });

    expect(reports()).toEqual([{ tags: { job: 'orphan-files' } }]);
  });
});

describe('initGlitchTip', () => {
  it('marks every report with the app it came from', () => {
    initGlitchTip({
      dsn: 'https://key@glitchtip.test/1',
      release: 'admin-api@1',
      environment: 'production',
      serverName: 'vp-admin-api',
    });

    expect(vi.mocked(init).mock.calls[0]?.[0]).toMatchObject({
      release: 'admin-api@1',
      initialScope: { tags: { app: 'admin-api' } },
      tracesSampleRate: 0,
    });
  });

  it('does nothing without a DSN', () => {
    expect(
      initGlitchTip({ dsn: '', release: 'r', environment: 'test', serverName: 'vp-admin-api' }),
    ).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });
});
