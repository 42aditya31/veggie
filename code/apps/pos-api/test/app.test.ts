import { createUnreachableDb } from '@vp/database/testing';
import { EnvValidationError, loadEnv } from '@vp/server-core';
import { describe, expect, it } from 'vitest';

import { EnvSchema } from '@/config/env';

import { buildTestApp, testEnvSource } from './helpers/build-test-app';

describe('pos-api foundation', () => {
  it('GET /healthz answers without touching the database', async () => {
    const app = await buildTestApp(createUnreachableDb());
    const res = await app.inject('/healthz');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', release: 'pos-api@test' });
    await app.close();
  });

  it('GET /readyz is 200 when the database answers', async () => {
    const app = await buildTestApp();
    expect((await app.inject('/readyz')).json()).toEqual({ status: 'ready' });
    await app.close();
  });

  it('GET /readyz is 503 when the database is unreachable', async () => {
    const db = createUnreachableDb();
    const app = await buildTestApp(db);
    const res = await app.inject('/readyz');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not_ready', reason: 'database' });
    await app.close();
    await db.destroy();
  });

  it('unknown API routes return the NOT_FOUND envelope', async () => {
    const app = await buildTestApp();
    const res = await app.inject('/api/pos/v1/does-not-exist');
    expect(res.statusCode).toBe(404);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
    await app.close();
  });
});

describe('pos-api environment', () => {
  it('fails with a readable list when required variables are missing', () => {
    try {
      loadEnv(EnvSchema, {});
      expect.unreachable('loadEnv should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      const message = (err as EnvValidationError).message;
      for (const name of ['DATABASE_URL', 'SESSION_PEPPER', 'PUBLIC_ORIGIN']) {
        expect(message).toContain(name);
      }
    }
  });

  it('validates MIN_CLIENT_VERSION and applies defaults', () => {
    expect(loadEnv(EnvSchema, testEnvSource)).toMatchObject({
      PORT: 4002,
      MIN_CLIENT_VERSION: '0.0.0',
    });
    expect(() => loadEnv(EnvSchema, { ...testEnvSource, MIN_CLIENT_VERSION: 'latest' })).toThrow(
      /MIN_CLIENT_VERSION/,
    );
  });
});
