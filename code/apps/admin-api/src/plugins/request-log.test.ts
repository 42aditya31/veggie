import { setTimeout as sleep } from 'node:timers/promises';

import { registerErrorHandling } from '@vp/server-core';
import Fastify, { type FastifyBaseLogger, LogController } from 'fastify';
import { describe, expect, it } from 'vitest';

import type { AdminActor } from '@/shared/actor';
import { rateLimited } from '@/shared/errors';
import { ROLE_PERMISSIONS } from '@/shared/permissions';

import { captureLogs } from '../../test/helpers/log-capture';
import { registerRequestLog } from './request-log';

const owner: AdminActor = {
  userId: 7,
  name: 'Anil Shah',
  role: 'owner',
  permissions: ROLE_PERMISSIONS.owner,
  sessionId: 3,
  requestId: '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10',
};

/** An app with the request log and a stand-in for the session plugin. */
function build(slowMs?: number) {
  const logs = captureLogs();
  const loggerInstance: FastifyBaseLogger = logs.logger;
  const app = Fastify({
    loggerInstance,
    logController: new LogController({ disableRequestLogging: true }),
  });
  registerErrorHandling(app);
  app.decorateRequest('actor', null);
  app.addHook('onRequest', (req, _reply, done) => {
    req.actor = req.headers['x-test-user'] === 'owner' ? owner : null;
    done();
  });
  registerRequestLog(app, slowMs);
  app.get('/customers/:id', () => ({ ok: true }));
  app.get('/limited', () => {
    throw rateLimited();
  });
  app.get('/slow', async () => {
    await sleep(30);
    return { ok: true };
  });
  const requestLines = () => logs.entries().filter((e) => e.msg === 'request');
  return { app, logs, requestLines };
}

describe('request log (04 §F.6)', () => {
  it('writes one info line per request: method, route pattern, status, ms, actor and role', async () => {
    const { app, logs, requestLines } = build();
    await app.inject({ url: '/customers/42', headers: { 'x-test-user': 'owner' } });

    const [line, ...others] = requestLines();
    expect(others).toEqual([]);
    expect(line).toMatchObject({
      level: 30,
      method: 'GET',
      route: '/customers/:id',
      status: 200,
      actorId: 7,
      role: 'owner',
    });
    expect(typeof line?.reqId).toBe('string');
    expect(typeof line?.ms).toBe('number');
    // The pattern, never the raw URL: paths can carry ids, queries can carry mobiles (§E.11).
    expect(logs.text()).not.toContain('/customers/42');
    await app.close();
  });

  it('logs requests without a session with a null actor', async () => {
    const { app, requestLines } = build();
    await app.inject({ url: '/customers/1' });
    expect(requestLines()[0]).toMatchObject({ actorId: null, role: null });
    await app.close();
  });

  it('logs rate-limit hits at warn', async () => {
    const { app, requestLines } = build();
    expect((await app.inject({ url: '/limited' })).statusCode).toBe(429);
    expect(requestLines()[0]).toMatchObject({ level: 40, status: 429 });
    await app.close();
  });

  it('logs slow requests at warn', async () => {
    const { app, requestLines } = build(20);
    await app.inject({ url: '/slow' });
    expect(requestLines()[0]).toMatchObject({ level: 40, route: '/slow', status: 200 });
    await app.close();
  });
});
