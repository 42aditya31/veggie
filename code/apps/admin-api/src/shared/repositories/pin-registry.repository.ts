import type { Database } from '@vp/database';
import { sql } from 'kysely';

import { PIN_CHANGE_LOCK_KEY } from '@/config/constants';

/** The queries behind {@link createPinRegistry} (04 §D.5, §E.6). */
export function createPinRegistryRepository() {
  return {
    /** Advisory lock 7101, held to the end of the transaction. */
    async lockPinChanges(db: Database): Promise<void> {
      await sql`select pg_advisory_xact_lock(${PIN_CHANGE_LOCK_KEY})`.execute(db);
    },

    findActiveCashierPinHashes: (db: Database) =>
      db.selectFrom('staff.cashiers').select('pin_hash').where('active', '=', true).execute(),
  };
}

export type PinRegistryRepository = ReturnType<typeof createPinRegistryRepository>;
