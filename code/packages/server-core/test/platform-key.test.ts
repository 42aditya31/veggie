import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import {
  EnvValidationError,
  loadEnv,
  PLATFORM_KEY_HEADER,
  registerErrorHandling,
  registerHealthRoutes,
  registerPlatformKey,
  requirePlatformKeys,
  serverEnvSchema,
} from '../src';

const KEY = 'k'.repeat(44);
const NEXT_KEY = 'n'.repeat(44);
const BASE_ENV = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  SESSION_PEPPER: Buffer.alloc(32, 7).toString('base64'),
  PORT: '4001',
  RELEASE: 'test@1',
  PUBLIC_ORIGIN: 'http://localhost:5173',
};

describe('PLATFORM_KEYS', () => {
  it('is an empty list when missing or blank (check off)', () => {
    expect(loadEnv(serverEnvSchema, BASE_ENV).PLATFORM_KEYS).toEqual([]);
    expect(loadEnv(serverEnvSchema, { ...BASE_ENV, PLATFORM_KEYS: ' , ' }).PLATFORM_KEYS).toEqual(
      [],
    );
  });

  it('splits, trims and keeps up to two keys', () => {
    const env = loadEnv(serverEnvSchema, { ...BASE_ENV, PLATFORM_KEYS: ` ${KEY} ,${NEXT_KEY}` });
    expect(env.PLATFORM_KEYS).toEqual([KEY, NEXT_KEY]);
  });

  it('refuses short keys and more than two', () => {
    expect(() => loadEnv(serverEnvSchema, { ...BASE_ENV, PLATFORM_KEYS: 'short' })).toThrow(
      /PLATFORM_KEYS/,
    );
    expect(() =>
      loadEnv(serverEnvSchema, { ...BASE_ENV, PLATFORM_KEYS: [KEY, NEXT_KEY, KEY].join(',') }),
    ).toThrow(/at most 2 keys/);
  });

  it('is required in production only', () => {
    const check = (NODE_ENV: string, PLATFORM_KEYS: string[]) => () => {
      requirePlatformKeys({ NODE_ENV, PLATFORM_KEYS });
    };
    expect(check('production', [])).toThrow(EnvValidationError);
    expect(check('production', [KEY])).not.toThrow();
    expect(check('development', [])).not.toThrow();
  });
});

describe('registerPlatformKey', () => {
  let app: FastifyInstance;

  const build = async (keys: readonly string[]) => {
    app = Fastify({ logger: false });
    registerErrorHandling(app);
    registerPlatformKey(app, { keys });
    registerHealthRoutes(app, { release: 'test@1', checks: {} });
    app.get('/api/x/v1/ping', () => ({ ok: true }));
    app.post('/api/x/v1/ping', () => ({ ok: true }));
    await app.ready();
  };

  afterEach(async () => {
    await app.close();
  });

  it('refuses a request without the key before the route runs', async () => {
    await build([KEY]);
    const res = await app.inject('/api/x/v1/ping');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
  });

  it('refuses a wrong key, including one of a different length', async () => {
    await build([KEY]);
    for (const value of ['x'.repeat(44), 'x', `${KEY}x`]) {
      const res = await app.inject({
        url: '/api/x/v1/ping',
        headers: { [PLATFORM_KEY_HEADER]: value },
      });
      expect(res.statusCode).toBe(403);
    }
  });

  it('lets the current and the next key through, on reads and writes', async () => {
    await build([KEY, NEXT_KEY]);
    for (const key of [KEY, NEXT_KEY]) {
      const get = await app.inject({
        url: '/api/x/v1/ping',
        headers: { [PLATFORM_KEY_HEADER]: key },
      });
      expect(get.statusCode).toBe(200);
      const post = await app.inject({
        method: 'POST',
        url: '/api/x/v1/ping',
        headers: { [PLATFORM_KEY_HEADER]: key },
      });
      expect(post.statusCode).toBe(200);
    }
  });

  it('leaves the health routes open for container checks', async () => {
    await build([KEY]);
    expect((await app.inject('/healthz')).statusCode).toBe(200);
    expect((await app.inject('/readyz?probe=1')).statusCode).toBe(200);
  });

  it('is off when no key is set', async () => {
    await build([]);
    expect((await app.inject('/api/x/v1/ping')).statusCode).toBe(200);
  });
});
