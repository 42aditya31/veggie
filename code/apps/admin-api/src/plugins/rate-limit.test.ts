import { registerErrorHandling } from '@vp/server-core';
import Fastify, { type FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';

import { RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import type { AdminActor } from '@/shared/actor';
import { ROLE_PERMISSIONS } from '@/shared/permissions';

import { registerRateLimit } from './rate-limit';
import { registerRbac } from './rbac';

function manager(userId: number): AdminActor {
  return {
    userId,
    name: `Manager ${String(userId)}`,
    role: 'manager',
    permissions: ROLE_PERMISSIONS.manager,
    sessionId: userId,
    requestId: '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10',
  };
}

/** The API scope's hooks, with a stand-in for the session plugin (user id from a header). */
async function build(): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  registerErrorHandling(app);
  app.decorateRequest('actor', null);
  app.addHook('onRequest', (req, _reply, done) => {
    const userId = req.headers['x-test-user'];
    req.actor = typeof userId === 'string' ? manager(Number(userId)) : null;
    done();
  });
  await registerRateLimit(app);
  registerRbac(app);
  app.get('/me', { config: { permission: 'authenticated' } }, () => ({ ok: true }));
  return app;
}

describe('rate limit (04 §E.8)', () => {
  it('counts refused requests too: past the limit, a caller without a session gets 429, not 401', async () => {
    const app = await build();
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) {
      expect((await app.inject({ url: '/me' })).statusCode).toBe(401);
    }
    const limited = await app.inject({ url: '/me' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await app.close();
  });

  it('keys on the signed-in user, so one user at the limit does not slow another on the same IP', async () => {
    const app = await build();
    const asUser = (userId: string) =>
      app.inject({ url: '/me', headers: { 'x-test-user': userId } });
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) {
      expect((await asUser('1')).statusCode).toBe(200);
    }
    expect((await asUser('1')).statusCode).toBe(429);
    expect((await asUser('2')).statusCode).toBe(200);
    expect((await app.inject({ url: '/me' })).statusCode).toBe(401);
    await app.close();
  });
});
