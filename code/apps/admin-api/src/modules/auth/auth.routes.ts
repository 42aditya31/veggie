import { login, logout, me } from '@vp/admin-contracts';

import { LOGIN_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { clearSessionCookie, setSessionCookie } from '@/plugins/auth';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { AuthService } from './auth.service';

/** Endpoints #1–#3 (04 §C.1). Method, path, schemas and permission come from the contract. */
export function registerAuthRoutes(app: ApiInstance, service: AuthService): void {
  app.post(
    routePath(login),
    {
      schema: { body: login.request.body, response: { 200: login.response[200] } },
      config: {
        permission: login.auth,
        // Per IP even with a session cookie (04 §E.8, review F-09).
        rateLimit: {
          max: LOGIN_RATE_LIMIT_PER_MINUTE,
          timeWindow: 60_000,
          keyGenerator: (req) => `login-ip:${req.ip}`,
        },
      },
    },
    async (req, reply) => {
      const result = await service.login(req.body, {
        requestId: req.id,
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });
      setSessionCookie(reply, result.token);
      return result.me;
    },
  );

  app.post(
    routePath(logout),
    { schema: { response: { 204: logout.response[204] } }, config: { permission: logout.auth } },
    async (req, reply) => {
      await service.logout(req.actor);
      clearSessionCookie(reply);
      return reply.code(204).send();
    },
  );

  app.get(
    routePath(me),
    { schema: { response: { 200: me.response[200] } }, config: { permission: me.auth } },
    (req) => service.me(requireActor(req.actor)),
  );
}
