import type { Database } from '@vp/database';

/** `platform.admin_users` sign-in state and `platform.admin_sessions` (14 §4.1). */
export function createAuthRepository() {
  return {
    findUserByMobile: (db: Database, mobile: string) =>
      db
        .selectFrom('platform.admin_users')
        .select(['id', 'name', 'role', 'mobile', 'pin_hash', 'active', 'locked_until'])
        .where('mobile', '=', mobile)
        .executeTakeFirst(),

    /** A user's PIN hash and sign-in state, to re-confirm the PIN (04 #89). */
    findPinState: (db: Database, userId: number) =>
      db
        .selectFrom('platform.admin_users')
        .select(['id', 'pin_hash', 'active', 'failed_attempts', 'locked_until'])
        .where('id', '=', userId)
        .executeTakeFirst(),

    /** Locks the user's row so concurrent sign-ins update the failure count one at a time. */
    lockLoginState: (db: Database, userId: number) =>
      db
        .selectFrom('platform.admin_users')
        .select(['active', 'failed_attempts', 'last_failed_at', 'locked_until'])
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirstOrThrow(),

    async setLoginState(
      db: Database,
      userId: number,
      state: { failedAttempts: number; lastFailedAt: Date | null; lockedUntil?: Date | null },
    ): Promise<void> {
      await db
        .updateTable('platform.admin_users')
        .set({
          failed_attempts: state.failedAttempts,
          last_failed_at: state.lastFailedAt,
          ...(state.lockedUntil === undefined ? {} : { locked_until: state.lockedUntil }),
        })
        .where('id', '=', userId)
        .execute();
    },

    async setPinHash(db: Database, userId: number, pinHash: string): Promise<void> {
      await db
        .updateTable('platform.admin_users')
        .set({ pin_hash: pinHash })
        .where('id', '=', userId)
        .execute();
    },

    async insertSession(
      db: Database,
      session: {
        userId: number;
        tokenHash: Buffer;
        now: Date;
        expiresAt: Date;
        ip: string;
        userAgent: string | null;
      },
    ): Promise<void> {
      await db
        .insertInto('platform.admin_sessions')
        .values({
          user_id: session.userId,
          token_hash: session.tokenHash,
          last_seen_at: session.now,
          expires_at: session.expiresAt,
          ip: session.ip,
          user_agent: session.userAgent,
        })
        .execute();
    },

    /** A session that is not revoked, not expired, not idle too long, of an active user. */
    findLiveSession: (db: Database, tokenHash: Buffer, now: Date, idleSince: Date) =>
      db
        .selectFrom('platform.admin_sessions as s')
        .innerJoin('platform.admin_users as u', 'u.id', 's.user_id')
        .select([
          's.id as sessionId',
          's.last_seen_at as lastSeenAt',
          'u.id as userId',
          'u.name as name',
          'u.role as role',
        ])
        .where('s.token_hash', '=', tokenHash)
        .where('s.revoked_at', 'is', null)
        .where('s.expires_at', '>', now)
        .where('s.last_seen_at', '>', idleSince)
        .where('u.active', '=', true)
        .executeTakeFirst(),

    async touchSession(db: Database, sessionId: number, now: Date): Promise<void> {
      await db
        .updateTable('platform.admin_sessions')
        .set({ last_seen_at: now })
        .where('id', '=', sessionId)
        .execute();
    },

    /** Returns true when this call revoked the session (false if it was already revoked). */
    async revokeSession(db: Database, sessionId: number, now: Date): Promise<boolean> {
      const result = await db
        .updateTable('platform.admin_sessions')
        .set({ revoked_at: now })
        .where('id', '=', sessionId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    findSessionUser: (db: Database, sessionId: number) =>
      db
        .selectFrom('platform.admin_sessions as s')
        .innerJoin('platform.admin_users as u', 'u.id', 's.user_id')
        .select(['u.id as id', 'u.name as name', 'u.role as role', 'u.mobile as mobile'])
        .select('s.expires_at as expiresAt')
        .where('s.id', '=', sessionId)
        .executeTakeFirstOrThrow(),
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
