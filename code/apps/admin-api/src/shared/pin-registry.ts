import type { Database } from '@vp/database';

import type { PinService } from './pin';
import type { PinRegistryRepository } from './repositories/pin-registry.repository';

/**
 * The PINs in use at the counter (02 §6.4): every active cashier PIN and the owner approval PIN
 * must differ. Every PIN change takes the PIN-change lock first, so two changes in parallel can
 * never pick the same PIN (04 §D.5, §E.6).
 */
export function createPinRegistry(d: { repo: PinRegistryRepository; pins: PinService }) {
  return {
    /** Serialises PIN changes until the transaction ends. */
    lock: (db: Database): Promise<void> => d.repo.lockPinChanges(db),

    /** Checks `pin` against every active cashier's hash, in parallel (≤ 21 verifies, §E.6). */
    async usedByActiveCashier(db: Database, pin: string): Promise<boolean> {
      const cashiers = await d.repo.findActiveCashierPinHashes(db);
      const matches = await Promise.all(cashiers.map((c) => d.pins.verify(c.pin_hash, pin)));
      return matches.includes(true);
    },
  };
}

export type PinRegistry = ReturnType<typeof createPinRegistry>;
