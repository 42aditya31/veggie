import { createUnreachableDb } from '@vp/database/testing';
import { EnvValidationError, loadEnv } from '@vp/server-core';
import { describe, expect, it } from 'vitest';

import { EnvSchema } from '@/config/env';

import { buildTestApp, testEnvSource } from './helpers/build-test-app';
import { captureLogs } from './helpers/log-capture';

describe('admin-api foundation', () => {
  it('GET /healthz answers without touching the database', async () => {
    const app = await buildTestApp({ db: createUnreachableDb() });
    const res = await app.inject('/healthz');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', release: 'admin-api@test' });
    await app.close();
  });

  it('GET /readyz is 503 when the newest migration is not applied', async () => {
    const app = await buildTestApp(); // the stub database answers, with no rows
    const res = await app.inject('/readyz');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not_ready', reason: 'migrations' });
    await app.close();
  });

  it('GET /readyz is 503 when the database is unreachable', async () => {
    const db = createUnreachableDb();
    const app = await buildTestApp({ db });
    const res = await app.inject('/readyz');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not_ready', reason: 'database' });
    await app.close();
    await db.destroy();
  });

  it('unknown API routes return the NOT_FOUND envelope', async () => {
    const app = await buildTestApp();
    const res = await app.inject('/api/admin/v1/does-not-exist');
    expect(res.statusCode).toBe(404);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
    await app.close();
  });

  it("logs one line per request in place of Fastify's two (04 §F.6)", async () => {
    const logs = captureLogs();
    const app = await buildTestApp({ logger: logs.logger });
    await app.inject('/api/admin/v1/auth/me');
    const messages = logs.entries().map((e) => e.msg);
    expect(messages).not.toContain('incoming request');
    expect(messages).not.toContain('request completed');
    expect(logs.entries().filter((e) => e.msg === 'request')).toMatchObject([
      { route: '/api/admin/v1/auth/me', status: 401, actorId: null },
    ]);
    await app.close();
  });
});

describe('admin-api environment', () => {
  it('fails with a readable list when required variables are missing', () => {
    expect(() => loadEnv(EnvSchema, {})).toThrow(EnvValidationError);
    try {
      loadEnv(EnvSchema, {});
    } catch (err) {
      const message = (err as EnvValidationError).message;
      for (const name of ['DATABASE_URL', 'SESSION_PEPPER', 'FILES_DIR', 'PUBLIC_ORIGIN']) {
        expect(message).toContain(name);
      }
    }
  });

  it('accepts the documented variables with defaults', () => {
    const { NODE_ENV: _ignored, ...rest } = testEnvSource;
    const env = loadEnv(EnvSchema, rest);
    expect(env.PORT).toBe(4001);
    expect(env.NODE_ENV).toBe('development');
  });
});
