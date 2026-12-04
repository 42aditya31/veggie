import type { FastifyInstance, FastifyReply } from 'fastify';

import { SESSION_COOKIE, SESSION_COOKIE_PATH, SESSION_LIFETIME_MS } from '@/config/constants';
import type { AdminActor } from '@/shared/actor';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, or null (04 §E.5). Set for every request under /api/admin/v1. */
    actor: AdminActor | null;
  }
}

/** `vp_admin_sid`: HttpOnly, Secure, SameSite=Strict, Path=/api/admin (02 §6.1, 04 §E.2). */
const COOKIE_OPTIONS = {
  path: SESSION_COOKIE_PATH,
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
} as const;

export function setSessionCookie(reply: FastifyReply, token: string): void {
  void reply.setCookie(SESSION_COOKIE, token, {
    ...COOKIE_OPTIONS,
    maxAge: SESSION_LIFETIME_MS / 1000,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  void reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}

export interface SessionResolver {
  resolveSession(token: string, requestId: string): Promise<AdminActor | null>;
}

/**
 * Resolves the session cookie to `req.actor` for every API request. When a request answered 401
 * presented a cookie that matches no live session, the stale cookie is cleared (04 §E.2).
 */
export function registerSessionAuth(api: FastifyInstance, sessions: SessionResolver): void {
  api.decorateRequest('actor', null);

  api.addHook('onRequest', async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    req.actor = token === undefined ? null : await sessions.resolveSession(token, req.id);
  });

  api.addHook('onSend', (req, reply, payload, done) => {
    if (reply.statusCode === 401 && req.actor === null && req.cookies[SESSION_COOKIE]) {
      clearSessionCookie(reply);
    }
    done(null, payload);
  });
}
