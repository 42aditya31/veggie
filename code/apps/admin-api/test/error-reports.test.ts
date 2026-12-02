// 04 §F.6: what a report of an unexpected error says about the request.
import { captureException } from '@sentry/node';
import { describe, expect, it, vi } from 'vitest';

import { buildApp } from '@/app';
import type { AdminActor } from '@/shared/actor';

import { createTestContainer } from './helpers/build-test-app';

vi.mock(import('@sentry/node'), async (original) => ({
  ...(await original()),
  captureException: vi.fn<typeof captureException>(),
}));

const manager: AdminActor = {
  userId: 7,
  name: 'Sunita Rao',
  role: 'manager',
  permissions: new Set(),
  sessionId: 1,
  requestId: 'request-1',
};

describe('an unexpected error', () => {
  it('is reported with its route and who was signed in, by id and role only', async () => {
    const container = createTestContainer();
    const app = await buildApp({
      ...container,
      auth: { ...container.auth, resolveSession: () => Promise.resolve(manager) },
      activity: { list: () => Promise.reject(new Error('boom')) },
    });

    const res = await app.inject({
      url: '/api/admin/v1/activity',
      headers: { cookie: 'vp_admin_sid=any', 'x-request-id': 'request-1' },
    });
    await app.close();

    expect(res.statusCode).toBe(500);
    expect(vi.mocked(captureException).mock.calls.map(([, hint]) => hint)).toEqual([
      {
        tags: {
          request_id: res.headers['x-request-id'],
          route: '/api/admin/v1/activity',
          actor_id: 7,
          actor_role: 'manager',
        },
      },
    ]);
  });
});
