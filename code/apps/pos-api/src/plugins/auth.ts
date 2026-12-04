import type { PosAuth } from '@vp/pos-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  COOKIE_PATH,
  DEVICE_COOKIE,
  DEVICE_COOKIE_MAX_AGE_S,
  SESSION_COOKIE,
} from '@/config/constants';
import type { SessionValidator } from '@/modules/session/session-validator';
import type { Actor, DeviceContext } from '@/shared/actor';
import { deviceNotPaired, sessionEnded, unauthenticated } from '@/shared/errors';
import type { TokenHasher } from '@/shared/tokens';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Who may call the route (06 §B.2). No default: the contract test fails a route without it. */
    auth?: PosAuth;
  }
  interface FastifyRequest {
    /** The paired counter, for `device`, `session` and `session-optional` routes. */
    device: DeviceContext | null;
    /** The signed-in cashier, for `session` routes. */
    actor: Actor | null;
  }
}

/** HttpOnly, Secure, SameSite=Strict, Path=/api/pos (06 §F.1). */
const COOKIE_OPTIONS = {
  path: COOKIE_PATH,
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
} as const;

export function setDeviceCookie(reply: FastifyReply, token: string): void {
  void reply.setCookie(DEVICE_COOKIE, token, {
    ...COOKIE_OPTIONS,
    maxAge: DEVICE_COOKIE_MAX_AGE_S,
  });
}

/** A browser-session cookie: no Max-Age, no idle timeout on the server (OD-04). */
export function setSessionCookie(reply: FastifyReply, token: string): void {
  void reply.setCookie(SESSION_COOKIE, token, COOKIE_OPTIONS);
}

export function clearSessionCookie(reply: FastifyReply): void {
  void reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}

function clearDeviceCookie(reply: FastifyReply): void {
  void reply.clearCookie(DEVICE_COOKIE, COOKIE_OPTIONS);
}

export const deviceCookie = (req: FastifyRequest): string | undefined => req.cookies[DEVICE_COOKIE];
export const sessionCookie = (req: FastifyRequest): string | undefined =>
  req.cookies[SESSION_COOKIE];

/** For handlers of `device` routes: the plugin has already refused requests without one. */
export function requireDevice(req: FastifyRequest): DeviceContext {
  if (!req.device) throw deviceNotPaired();
  return req.device;
}

/** For handlers of `session` routes. */
export function requireActor(req: FastifyRequest): Actor {
  if (!req.actor) throw unauthenticated();
  return req.actor;
}

/**
 * Device and session authentication (06 §B.2 steps 5–6, §B.7) as one onRequest hook: the device
 * from `vp_pos_device` (else `401 DEVICE_NOT_PAIRED`, cookie cleared), then for `session` routes
 * the validator (else `401 UNAUTHENTICATED` / `SESSION_ENDED` with the reason).
 */
export function registerAuth(
  api: FastifyInstance,
  d: { validator: SessionValidator; hashToken: TokenHasher },
): void {
  api.decorateRequest('device', null);
  api.decorateRequest('actor', null);

  api.addHook('onRequest', async (req, reply) => {
    const auth = req.routeOptions.config.auth;
    if (auth === undefined || auth === 'none') return;

    const token = deviceCookie(req);
    const device = token ? await d.validator.resolveDevice(d.hashToken(token)) : null;
    if (!device || token === undefined) {
      if (token !== undefined) clearDeviceCookie(reply);
      throw deviceNotPaired();
    }
    req.device = device;
    if (auth !== 'session') return;

    const sid = sessionCookie(req);
    if (sid === undefined) throw unauthenticated();
    const check = await d.validator.check(d.hashToken(sid), d.hashToken(token));
    switch (check.state) {
      case 'active':
        req.actor = check.actor;
        return;
      case 'none':
        clearSessionCookie(reply);
        throw unauthenticated();
      case 'ended':
        throw sessionEnded(check.reason);
      case 'device_revoked':
        clearDeviceCookie(reply);
        throw deviceNotPaired();
    }
  });
}
