import type { Database } from '@vp/database';
import { sql } from 'kysely';

import { OWNER_RECOVERY_LOCK_KEY } from '@/config/constants';

/** Audit rows that track a setup key (spec 17 §2.4): `entity_id` is the key's short name. */
export const SETUP_KEY_ENTITY = 'owner_recovery_key';
export const SETUP_KEY_USED = 'owner_recovery.used';
export const SETUP_KEY_FAILED = 'owner_recovery.failed';

export interface SetupKeyState {
  used: boolean;
  failures: number;
}

/** The queries behind the owner PIN reset with the setup key (spec 17 §2). */
export function createOwnerRecoveryRepository() {
  return {
    /**
     * Advisory lock 7102 to the end of the transaction: two resets at the same moment run one
     * after the other, so the second one sees the key as used.
     */
    async lock(db: Database): Promise<void> {
      await sql`select pg_advisory_xact_lock(${OWNER_RECOVERY_LOCK_KEY})`.execute(db);
    },

    /** What the audit log says about one key: used or not, and how many wrong tries. */
    async keyState(db: Database, keyId: string): Promise<SetupKeyState> {
      const rows = await db
        .selectFrom('platform.audit_log')
        .select((eb) => ['action', eb.fn.countAll<string>().as('count')])
        .where('entity_type', '=', SETUP_KEY_ENTITY)
        .where('entity_id', '=', keyId)
        .where('action', 'in', [SETUP_KEY_USED, SETUP_KEY_FAILED])
        .groupBy('action')
        .execute();
      const count = (action: string) => Number(rows.find((r) => r.action === action)?.count ?? 0);
      return { used: count(SETUP_KEY_USED) > 0, failures: count(SETUP_KEY_FAILED) };
    },
  };
}

export type OwnerRecoveryRepository = ReturnType<typeof createOwnerRecoveryRepository>;
