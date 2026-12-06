import type { Database } from '@vp/database';

import { generatePin, type PinService } from './pin';
import type { PinRegistryRepository } from './repositories/pin-registry.repository';

/** Cashier PINs have 4 digits (04 §C.13, E.6). */
const CASHIER_PIN_DIGITS = 4;
/** A server-generated cashier PIN is drawn again at most this many times (E.6). */
const MAX_PIN_DRAWS = 20;

/**
 * The PINs in use at the counter (02 §6.4): every active cashier PIN and the owner approval PIN
 * must differ. Every PIN change takes the PIN-change lock first, so two changes in parallel can
 * never pick the same PIN (04 §D.5, §E.6).
 */
export function createPinRegistry(d: { repo: PinRegistryRepository; pins: PinService }) {
  /** True when `pin` opens any of the hashes; up to 21 Argon2 checks run in parallel (§E.6). */
  async function matchesAny(hashes: readonly string[], pin: string): Promise<boolean> {
    const matches = await Promise.all(hashes.map((hash) => d.pins.verify(hash, pin)));
    return matches.includes(true);
  }

  return {
    /** Serialises PIN changes until the transaction ends. */
    lock: (db: Database): Promise<void> => d.repo.lockPinChanges(db),

    /** Checks `pin` against every active cashier's hash. */
    async usedByActiveCashier(db: Database, pin: string): Promise<boolean> {
      const cashiers = await d.repo.findActiveCashierPinHashes(db);
      return matchesAny(
        cashiers.map((c) => c.pin_hash),
        pin,
      );
    },

    /**
     * True when a PIN chosen by the user is taken at the counter: by an active cashier or by the
     * owner approval PIN (§E.6). The answer never says which. Call it under the PIN-change lock.
     */
    async takenAtCounter(db: Database, pin: string): Promise<boolean> {
      const cashiers = await d.repo.findActiveCashierPinHashes(db);
      const approval = await d.repo.findApprovalPinHash(db);
      return matchesAny([...cashiers.map((c) => c.pin_hash), ...(approval ? [approval] : [])], pin);
    },

    /**
     * A new 4-digit cashier PIN that no active cashier and not the owner approval PIN uses,
     * drawn again up to 20 times (§E.6). Call it under the PIN-change lock.
     */
    async freeCashierPin(db: Database): Promise<string> {
      const cashiers = await d.repo.findActiveCashierPinHashes(db);
      const approval = await d.repo.findApprovalPinHash(db);
      const hashes = [...cashiers.map((c) => c.pin_hash), ...(approval ? [approval] : [])];
      for (let draw = 0; draw < MAX_PIN_DRAWS; draw += 1) {
        const pin = generatePin(CASHIER_PIN_DIGITS);
        if (!(await matchesAny(hashes, pin))) return pin;
      }
      throw new Error(`no free cashier PIN after ${String(MAX_PIN_DRAWS)} draws`);
    },
  };
}

export type PinRegistry = ReturnType<typeof createPinRegistry>;
