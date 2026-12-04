import {
  getSession,
  getSessionOptions,
  getSessionSummary,
  signIn,
  signOut,
} from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import {
  clearSessionCookie,
  requireActor,
  requireDevice,
  sessionCookie,
  setSessionCookie,
} from '@/plugins/auth';
import { rateLimitBucket } from '@/plugins/rate-limit';
import { routePath } from '@/shared/route-path';

import type { SessionService } from './session.service';

/** #4–#8 (06 §D.2). The PIN is never logged (06 §F.4). */
export const sessionRoutes =
  (deps: { sessions: SessionService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.get(
      routePath(getSessionOptions),
      { schema: { response: getSessionOptions.response }, config: { auth: 'device' } },
      async (req) => deps.sessions.options(requireDevice(req)),
    );

    app.post(
      routePath(signIn),
      {
        schema: { body: signIn.request.body, response: signIn.response },
        config: { auth: 'device', rateLimit: rateLimitBucket('signIn') },
      },
      async (req, reply) => {
        const { response, token } = await deps.sessions.signIn(requireDevice(req), req.body);
        setSessionCookie(reply, token);
        return reply.code(201).send(response);
      },
    );

    app.get(
      routePath(getSession),
      { schema: { response: getSession.response }, config: { auth: 'session' } },
      async (req) => deps.sessions.current(requireActor(req)),
    );

    app.get(
      routePath(getSessionSummary),
      { schema: { response: getSessionSummary.response }, config: { auth: 'session' } },
      async (req) => deps.sessions.summary(requireActor(req)),
    );

    app.delete(routePath(signOut), { config: { auth: 'session-optional' } }, async (req, reply) => {
      await deps.sessions.signOut(requireDevice(req), sessionCookie(req));
      clearSessionCookie(reply);
      return reply.code(204).send();
    });
    done();
  };
