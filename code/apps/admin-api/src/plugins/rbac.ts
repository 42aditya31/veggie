import type { AdminAuth } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';

import { forbidden, unauthenticated } from '@/shared/errors';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Who may call the route (04 §C.0.2): `public`, `authenticated` or a permission key. */
    permission?: AdminAuth;
  }
}

/**
 * Role-based access (04 §E.5). Every route must declare `config.permission`, or the app refuses
 * to start, so no route is public by accident. The check runs before body validation: callers
 * without a session or the key learn nothing about the input rules.
 */
export function registerRbac(api: FastifyInstance): void {
  api.addHook('onRoute', (route) => {
    if (route.config?.permission === undefined) {
      throw new Error(
        `${String(route.method)} ${route.url} declares no config.permission (04 §E.5)`,
      );
    }
  });

  api.addHook('preValidation', (req, _reply, done) => {
    const { permission } = req.routeOptions.config;
    if (permission === 'public') {
      done();
      return;
    }
    if (!req.actor) {
      done(unauthenticated());
      return;
    }
    const allowed =
      permission === 'authenticated' ||
      (permission !== undefined && req.actor.permissions.has(permission));
    done(allowed ? undefined : forbidden());
  });
}
