import { createHmac, randomBytes } from 'node:crypto';

import { AdminRole, type LoginRequest, type MeResponse } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import type { Logger } from '@vp/server-core';

import {
  LOGIN_FAILURE_WINDOW_MS,
  LOGIN_LOCK_MS,
  LOGIN_MAX_FAILURES,
  SESSION_IDLE_MS,
  SESSION_LIFETIME_MS,
  SESSION_TOUCH_MS,
} from '@/config/constants';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';
import { invalidCredentials, loginLocked, unauthenticated, wrongPin } from '@/shared/errors';
import { ROLE_PERMISSIONS } from '@/shared/permissions';
import type { PinService } from '@/shared/pin';
import type { AuditRepository } from '@/shared/repositories/audit.repository';
import { inTransaction } from '@/shared/transaction';

import { toMeResponse } from './auth.mapper';
import type { AuthRepository } from './auth.repository';

export interface LoginMeta {
  requestId: string;
  ip: string;
  userAgent: string | undefined;
}

export interface LoginResult {
  /** Opaque session token for the cookie; only its HMAC is stored (04 §E.2). */
  token: string;
  me: MeResponse;
}

/** Sign-in, sessions and sign-out for back-office users (04 §C.1, §E.1–§E.3). */
export function createAuthService(d: {
  db: Database;
  repo: AuthRepository;
  audit: AuditRepository;
  pins: PinService;
  clock: Clock;
  logger: Logger;
  /** HMAC key for session tokens (SESSION_PEPPER, decoded). */
  sessionPepper: Buffer;
}) {
  const hashToken = (token: string): Buffer =>
    createHmac('sha256', d.sessionPepper).update(token).digest();

  const loginFailed = (entityId: string, requestId: string) => ({
    actorType: 'system' as const,
    actorId: null,
    action: 'auth.login_failed',
    entityType: 'admin_user',
    entityId,
    requestId,
  });

  /**
   * Counts a wrong PIN (04 §E.3): a failure more than 15 minutes after the previous one starts a
   * new count; the 5th locks sign-in for 15 minutes. Returns the lock end when the account is
   * locked, by this attempt or by a parallel one.
   */
  async function recordFailure(userId: number, now: Date, requestId: string): Promise<Date | null> {
    const outcome = await inTransaction(d.db, async (trx) => {
      const state = await d.repo.lockLoginState(trx, userId);
      if (state.locked_until && state.locked_until > now) {
        return { lockedUntil: state.locked_until, lockedNow: false };
      }

      const recent =
        state.last_failed_at !== null &&
        now.getTime() - state.last_failed_at.getTime() <= LOGIN_FAILURE_WINDOW_MS;
      const failures = recent ? state.failed_attempts + 1 : 1;
      const lockedUntil =
        failures >= LOGIN_MAX_FAILURES ? new Date(now.getTime() + LOGIN_LOCK_MS) : null;

      await d.repo.setLoginState(trx, userId, {
        failedAttempts: lockedUntil ? 0 : failures,
        lastFailedAt: now,
        ...(lockedUntil ? { lockedUntil } : {}),
      });
      await d.audit.insert(trx, loginFailed(String(userId), requestId));
      if (lockedUntil) {
        await d.audit.insert(trx, {
          ...loginFailed(String(userId), requestId),
          action: 'auth.locked',
          after: { lockedUntil: lockedUntil.toISOString() },
        });
      }
      return { lockedUntil, lockedNow: lockedUntil !== null };
    });
    if (outcome.lockedNow && outcome.lockedUntil) {
      // After commit, once per lock (04 §F.6). The user id only: never the mobile (§E.11).
      d.logger.warn(
        { reqId: requestId, userId, until: outcome.lockedUntil.toISOString() },
        'admin sign-in locked',
      );
    }
    return outcome.lockedUntil;
  }

  return {
    async login(input: LoginRequest, meta: LoginMeta): Promise<LoginResult> {
      const now = d.clock.now();
      const user = await d.repo.findUserByMobile(d.db, input.mobile);

      // Unknown mobile and inactive user: same answer and the same Argon2 work as a wrong PIN.
      if (!user?.active) {
        await d.pins.verifyDummy(input.pin);
        await d.audit.insert(d.db, loginFailed(user ? String(user.id) : 'unknown', meta.requestId));
        throw invalidCredentials();
      }
      if (user.locked_until && user.locked_until > now) throw loginLocked(user.locked_until);

      // Argon2 runs before any transaction: it is slow and must not hold row locks (14 §6).
      if (!(await d.pins.verify(user.pin_hash, input.pin))) {
        const lockedUntil = await recordFailure(user.id, now, meta.requestId);
        throw lockedUntil ? loginLocked(lockedUntil) : invalidCredentials();
      }
      const rehashed = d.pins.needsRehash(user.pin_hash) ? await d.pins.hash(input.pin) : null;

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
      await inTransaction(d.db, async (trx) => {
        // Re-check under the row lock: the user may have been deactivated or locked meanwhile.
        const state = await d.repo.lockLoginState(trx, user.id);
        if (!state.active) throw invalidCredentials();
        if (state.locked_until && state.locked_until > now) throw loginLocked(state.locked_until);

        await d.repo.setLoginState(trx, user.id, {
          failedAttempts: 0,
          lastFailedAt: null,
          lockedUntil: null,
        });
        if (rehashed) await d.repo.setPinHash(trx, user.id, rehashed);
        await d.repo.insertSession(trx, {
          userId: user.id,
          tokenHash: hashToken(token),
          now,
          expiresAt,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        });
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: user.id,
          action: 'auth.login_succeeded',
          entityType: 'admin_user',
          entityId: String(user.id),
          requestId: meta.requestId,
        });
      });
      return { token, me: toMeResponse({ ...user, expiresAt }) };
    },

    /**
     * Re-confirms the signed-in user's back-office PIN before a sensitive change (04 #89). It
     * counts like a sign-in attempt (§E.3, 03 "Wrong tries count towards the sign-in lock"):
     * refused while sign-in is locked, a wrong PIN adds a failure and can start the lock, and the
     * right PIN clears the count.
     */
    async confirmPin(actor: AdminActor, pin: string): Promise<void> {
      const now = d.clock.now();
      const user = await d.repo.findPinState(d.db, actor.userId);
      if (!user?.active) throw unauthenticated();
      if (user.locked_until && user.locked_until > now) throw loginLocked(user.locked_until);

      if (!(await d.pins.verify(user.pin_hash, pin))) {
        const lockedUntil = await recordFailure(user.id, now, actor.requestId);
        throw lockedUntil ? loginLocked(lockedUntil) : wrongPin();
      }
      if (user.failed_attempts > 0) {
        await d.repo.setLoginState(d.db, user.id, { failedAttempts: 0, lastFailedAt: null });
      }
    },

    /**
     * The session behind a cookie token, or null when it is unknown, revoked, idle for more than
     * 12 h, past its 7-day end, or its user is inactive. Activity slides `last_seen_at`, written
     * at most once a minute (04 §E.2).
     */
    async resolveSession(token: string, requestId: string): Promise<AdminActor | null> {
      if (token.length === 0 || token.length > 128) return null;
      const now = d.clock.now();
      const session = await d.repo.findLiveSession(
        d.db,
        hashToken(token),
        now,
        new Date(now.getTime() - SESSION_IDLE_MS),
      );
      if (!session) return null;
      if (now.getTime() - session.lastSeenAt.getTime() >= SESSION_TOUCH_MS) {
        await d.repo.touchSession(d.db, session.sessionId, now);
      }
      const role = AdminRole.parse(session.role);
      return {
        userId: session.userId,
        name: session.name,
        role,
        permissions: ROLE_PERMISSIONS[role],
        sessionId: session.sessionId,
        requestId,
      };
    },

    /**
     * Whether a session still holds, without counting as activity: an open event stream checks
     * this every minute and must not keep an idle session alive (04 §B.9, §E.2).
     */
    async isSessionLive(token: string): Promise<boolean> {
      if (token.length === 0 || token.length > 128) return false;
      const now = d.clock.now();
      const session = await d.repo.findLiveSession(
        d.db,
        hashToken(token),
        now,
        new Date(now.getTime() - SESSION_IDLE_MS),
      );
      return session !== undefined;
    },

    /** Revokes the current session; without one there is nothing to do (04 §C.1 #2). */
    async logout(actor: AdminActor | null): Promise<void> {
      if (!actor) return;
      const now = d.clock.now();
      await inTransaction(d.db, async (trx) => {
        if (!(await d.repo.revokeSession(trx, actor.sessionId, now))) return;
        await d.audit.insert(trx, {
          actorType: 'admin_user',
          actorId: actor.userId,
          action: 'auth.logout',
          entityType: 'admin_user',
          entityId: String(actor.userId),
          requestId: actor.requestId,
        });
      });
    },

    async me(actor: AdminActor): Promise<MeResponse> {
      return toMeResponse(await d.repo.findSessionUser(d.db, actor.sessionId));
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
