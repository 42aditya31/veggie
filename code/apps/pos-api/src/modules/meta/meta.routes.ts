import { getMeta } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import type { Env } from '@/config/env';
import type { Clock } from '@/shared/clock';
import { routePath } from '@/shared/route-path';

/** #18 (06 §C.14): the oldest allowed pos-web version, this release and the server time. */
export const metaRoutes =
  (deps: {
    env: Pick<Env, 'MIN_CLIENT_VERSION' | 'RELEASE'>;
    clock: Clock;
  }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(getMeta),
      { schema: { response: getMeta.response }, config: { auth: 'none' } },
      () => ({
        minClientVersion: deps.env.MIN_CLIENT_VERSION,
        serverRelease: deps.env.RELEASE,
        serverTime: deps.clock.now().toISOString(),
      }),
    );
    done();
  };
