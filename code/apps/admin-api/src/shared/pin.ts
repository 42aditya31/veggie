import { randomBytes, randomInt } from 'node:crypto';

import argon2 from 'argon2';

/**
 * A new random PIN, zero-padded: 6 digits for back-office logins (OD-03), 4 for cashiers
 * (04 §E.6). Always crypto.randomInt, never Math.random.
 */
export function generatePin(
  digits: number,
  random: (min: number, max: number) => number = randomInt,
): string {
  return String(random(0, 10 ** digits)).padStart(digits, '0');
}

/** Argon2id at the OWASP minimum (04 §E.6). This module is the only caller of argon2. */
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function createPinService() {
  let dummyHash: Promise<string> | undefined;
  return {
    hash: (pin: string): Promise<string> => argon2.hash(pin, OPTIONS),
    verify: (hash: string, pin: string): Promise<boolean> => argon2.verify(hash, pin),
    /** True when the hash was made with other parameters; sign-in then re-hashes (04 §E.1). */
    needsRehash: (hash: string): boolean => argon2.needsRehash(hash, OPTIONS),
    /**
     * Does the work of a real check when no user matches, so the response time does not reveal
     * whether a mobile number has a login (04 §E.1).
     */
    async verifyDummy(pin: string): Promise<void> {
      dummyHash ??= argon2.hash(randomBytes(32).toString('base64url'), OPTIONS);
      await argon2.verify(await dummyHash, pin);
    },
  };
}

export type PinService = ReturnType<typeof createPinService>;
