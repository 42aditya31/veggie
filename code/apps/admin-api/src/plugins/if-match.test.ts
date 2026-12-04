import { ErrorEnvelope } from '@vp/api-core';
import { registerErrorHandling } from '@vp/server-core';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

import { ifMatchOf, registerIfMatch } from './if-match';

function build() {
  const app = Fastify({ logger: false });
  registerErrorHandling(app);
  registerIfMatch(app);
  app.patch('/things', { config: { ifMatch: true } }, (req) => ({ version: ifMatchOf(req) }));
  app.patch('/free', () => ({ ok: true }));
  return app;
}

describe('If-Match (04 §C.0.1)', () => {
  it('hands the quoted version to the route', async () => {
    const app = build();
    const res = await app.inject({
      method: 'PATCH',
      url: '/things',
      headers: { 'if-match': '"1796025600000"' },
    });
    expect(res.json()).toEqual({ version: 1_796_025_600_000 });
    await app.close();
  });

  it.each([undefined, '1796025600000', 'W/"1796025600000"', '"abc"', '*'])(
    'answers 400 "Refresh and try again." for If-Match %s',
    async (ifMatch) => {
      const app = build();
      const res = await app.inject({
        method: 'PATCH',
        url: '/things',
        headers: ifMatch === undefined ? {} : { 'if-match': ifMatch },
      });
      expect(res.statusCode).toBe(400);
      expect(ErrorEnvelope.parse(res.json()).error).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Refresh and try again.',
        details: { fieldErrors: { 'headers.if-match': 'Refresh and try again.' } },
      });
      await app.close();
    },
  );

  it('ignores the header on routes that do not ask for it', async () => {
    const app = build();
    expect((await app.inject({ method: 'PATCH', url: '/free' })).statusCode).toBe(200);
    await app.close();
  });
});
