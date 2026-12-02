import { Writable } from 'node:stream';

import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  appError,
  EnvValidationError,
  loadEnv,
  registerErrorHandling,
  registerHealthRoutes,
  registerRequestId,
  requestIdOptions,
  scrubEvent,
  serverEnvSchema,
} from '../src';
import { REDACT_PATHS } from '../src/logger';

const PEPPER = Buffer.alloc(32, 7).toString('base64');

describe('loadEnv', () => {
  it('reports every missing or invalid variable at once', () => {
    let error: unknown;
    try {
      loadEnv(serverEnvSchema, { PORT: 'abc', DATABASE_URL: 'http://x' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    const msg = (error as EnvValidationError).message;
    for (const name of ['PORT', 'DATABASE_URL', 'SESSION_PEPPER', 'RELEASE', 'PUBLIC_ORIGIN']) {
      expect(msg).toContain(name);
    }
  });

  it('applies defaults and coerces types', () => {
    const env = loadEnv(serverEnvSchema, {
      PORT: '4001',
      DATABASE_URL: 'postgres://u:p@localhost:5432/veggiepoint',
      SESSION_PEPPER: PEPPER,
      RELEASE: 'admin-api@dev',
      PUBLIC_ORIGIN: 'http://localhost:5173',
    });
    expect(env).toMatchObject({
      PORT: 4001,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      GLITCHTIP_DSN: '',
    });
  });

  it('rejects a pepper shorter than 32 bytes', () => {
    const result = serverEnvSchema.shape.SESSION_PEPPER.safeParse(
      Buffer.alloc(16).toString('base64'),
    );
    expect(result.success).toBe(false);
  });
});

describe('HTTP foundation', () => {
  let app: FastifyInstance;

  const build = async (ready: () => Promise<void>) => {
    app = Fastify({ logger: false, ...requestIdOptions }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerErrorHandling(app);
    registerRequestId(app);
    registerHealthRoutes(app, { release: 'test@1', checks: { database: ready } });
    await app.register(
      (api, _o, done) => {
        api.withTypeProvider<ZodTypeProvider>().post(
          '/echo',
          {
            schema: {
              body: z.object({
                qty: z.number().int().positive('Enter the quantity.'),
                customer: z
                  .object({ mobile: z.string().regex(/^\d{10}$/, 'Enter a 10-digit mobile.') })
                  .optional(),
              }),
            },
          },
          (req) => req.body,
        );
        api.get('/conflict', () => {
          throw appError('PRECONDITION_FAILED', 'Updated elsewhere. Showing the latest.');
        });
        api.get('/boom', () => {
          throw new Error('SELECT * FROM secret_table failed');
        });
        done();
      },
      { prefix: '/api/test/v1' },
    );
    await app.ready();
  };

  afterEach(async () => {
    await app.close();
  });

  it('serves liveness and readiness', async () => {
    await build(() => Promise.resolve());
    expect((await app.inject('/healthz')).json()).toEqual({ status: 'ok', release: 'test@1' });
    const ready = await app.inject('/readyz');
    expect(ready.statusCode).toBe(200);
  });

  it('turns a failing readiness check into 503 naming the check only', async () => {
    await build(() => Promise.reject(new Error('ECONNREFUSED 10.0.0.5:5432')));
    const res = await app.inject('/readyz');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ status: 'not_ready', reason: 'database' });
  });

  it('maps Zod validation failures to VALIDATION_FAILED with field errors', async () => {
    await build(() => Promise.resolve());
    const res = await app.inject({
      method: 'POST',
      url: '/api/test/v1/echo',
      payload: { qty: -1 },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json<{
      error: { code: string; details: { fieldErrors: Record<string, string> } };
    }>();
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(Object.keys(body.error.details.fieldErrors)).toContain('qty');
  });

  it('uses the first failing field message as the envelope message (04 §B.5)', async () => {
    await build(() => Promise.resolve());
    const res = await app.inject({
      method: 'POST',
      url: '/api/test/v1/echo',
      payload: { qty: 0, customer: { mobile: '12' } },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Enter the quantity.',
        details: {
          fieldErrors: {
            qty: 'Enter the quantity.',
            'customer.mobile': 'Enter a 10-digit mobile.',
          },
        },
      },
    });
  });

  it('renders AppErrors with their status and echoes the request id', async () => {
    await build(() => Promise.resolve());
    const id = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';
    const res = await app.inject({ url: '/api/test/v1/conflict', headers: { 'x-request-id': id } });
    expect(res.statusCode).toBe(412);
    expect(res.headers['x-request-id']).toBe(id);
    expect(res.json()).toEqual({
      error: {
        code: 'PRECONDITION_FAILED',
        message: 'Updated elsewhere. Showing the latest.',
        requestId: id,
      },
    });
  });

  it('never leaks internals on unexpected errors', async () => {
    await build(() => Promise.resolve());
    const res = await app.inject('/api/test/v1/boom');
    expect(res.statusCode).toBe(500);
    expect(res.json<{ error: { code: string; message: string } }>().error).toMatchObject({
      code: 'INTERNAL',
      message: 'Something went wrong. Try again.',
    });
    expect(res.body).not.toContain('secret_table');
  });

  it('answers unknown routes with the NOT_FOUND envelope and a generated UUID', async () => {
    await build(() => Promise.resolve());
    const res = await app.inject({ url: '/nope', headers: { 'x-request-id': 'not-a-uuid' } });
    expect(res.statusCode).toBe(404);
    const { error } = res.json<{ error: { code: string; requestId: string } }>();
    expect(error.code).toBe('NOT_FOUND');
    expect(error.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('scrubEvent', () => {
  it('removes secrets and masks mobile numbers', () => {
    const event = scrubEvent({
      type: undefined,
      message: 'lookup failed for 9844455667',
      request: {
        cookies: { vp_pos_sid: 'x' },
        headers: { cookie: 'a=b', authorization: 'Bearer t', 'user-agent': 'ua' },
        data: {
          pin: '1234',
          currentPin: '482913',
          newPin: '4321',
          customer: { mobile: '+91 98444 55667' },
        },
      },
    });
    expect(event.message).toBe('lookup failed for +91 XXXXX XXXXX');
    expect(event.request).toEqual({
      headers: { 'user-agent': 'ua' },
      data: {
        pin: '[REDACTED]',
        currentPin: '[REDACTED]',
        newPin: '[REDACTED]',
        customer: { mobile: '+91 XXXXX XXXXX' },
      },
    });
  });
});

describe('log redaction', () => {
  it('never writes a PIN field, whatever the request names it', () => {
    const lines: string[] = [];
    const log = pino(
      { redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } },
      {
        write: (line: string) => lines.push(line),
      },
    );
    log.info({ body: { pin: '1111', approvalPin: '2222', currentPin: '482913', newPin: '4321' } });
    expect(lines.join('')).not.toMatch(/1111|2222|482913|4321/);
  });
});

describe('error mapping hook and busy answers (04 §B.6, §F.6)', () => {
  it('passes the request to mapError and logs a deliberate 503 at warn', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const logger: FastifyBaseLogger = pino({ level: 'info' }, sink);
    const app = Fastify({ loggerInstance: logger });
    registerErrorHandling(app, {
      mapError: (err, req) =>
        err instanceof Error && err.message === 'deadlock'
          ? appError('BUSY_RETRY', `Busy on ${req.method}`)
          : undefined,
    });
    app.get('/busy', () => {
      throw new Error('deadlock');
    });

    const res = await app.inject('/busy');
    await app.close();

    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: { code: 'BUSY_RETRY', message: 'Busy on GET' } });
    const levels = lines.map(
      (line) => z.object({ level: z.number() }).parse(JSON.parse(line)).level,
    );
    expect(levels).toContain(40);
    expect(levels).not.toContain(50);
  });
});
