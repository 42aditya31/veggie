import { registerErrorHandling } from '@vp/server-core';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { AdminActor } from '@/shared/actor';
import { ROLE_PERMISSIONS } from '@/shared/permissions';

import { registerRbac } from './rbac';

const manager: AdminActor = {
  userId: 2,
  name: 'Sunita Rao',
  role: 'manager',
  permissions: ROLE_PERMISSIONS.manager,
  sessionId: 9,
  requestId: '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10',
};

/** An app with the RBAC hook and a stand-in for the session plugin (actor from a header). */
function build(): FastifyInstance {
  const app = Fastify({ logger: false });
  registerErrorHandling(app);
  app.decorateRequest('actor', null);
  app.addHook('onRequest', (req, _reply, done) => {
    req.actor = req.headers['x-test-actor'] === 'manager' ? manager : null;
    done();
  });
  registerRbac(app);
  return app;
}

describe('RBAC (04 §E.5)', () => {
  it('refuses a route that declares no permission', async () => {
    const app = build();
    expect(() => app.get('/no-permission', () => ({ ok: true }))).toThrow(
      'GET /no-permission declares no config.permission (04 §E.5)',
    );
    await app.close();
  });

  it('checks the route permission: 401 without a session, 403 without the key', async () => {
    const app = build();
    app.get('/settings', { config: { permission: 'settings:edit' } }, () => ({ ok: true }));
    app.get('/stock', { config: { permission: 'stock:adjust' } }, () => ({ ok: true }));
    app.get('/me', { config: { permission: 'authenticated' } }, () => ({ ok: true }));
    app.get('/open', { config: { permission: 'public' } }, () => ({ ok: true }));
    const as = (url: string, actor?: string) =>
      app.inject({ url, headers: actor ? { 'x-test-actor': actor } : {} });

    expect((await as('/settings')).statusCode).toBe(401);
    expect((await as('/settings', 'manager')).json()).toMatchObject({
      error: { code: 'FORBIDDEN', message: "You don't have access to this." },
    });
    expect((await as('/stock', 'manager')).statusCode).toBe(200);
    expect((await as('/me')).statusCode).toBe(401);
    expect((await as('/me', 'manager')).statusCode).toBe(200);
    expect((await as('/open')).statusCode).toBe(200);
    await app.close();
  });
});
