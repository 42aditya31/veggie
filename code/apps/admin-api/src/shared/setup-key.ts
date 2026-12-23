import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Every setup key starts with this, so a person (or a secret scanner) can tell what it is. */
export const SETUP_KEY_PREFIX = 'vpsk_';

/** sha256 of the key as typed, without spaces around it, in lowercase hex. */
export const hashSetupKey = (key: string): string =>
  createHash('sha256').update(key.trim(), 'utf8').digest('hex');

/**
 * A new owner setup key (spec 17 §2.2): 32 random bytes, so 256 bits nobody can guess. Because
 * the key is random and long, a fast sha256 is enough to store it: a slow hash such as Argon2
 * protects short secrets (PINs, passwords), which this is not. The hash has no `$` signs either,
 * so it is safe in any .env file.
 */
export function generateSetupKey(): { key: string; hash: string } {
  const key = `${SETUP_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { key, hash: hashSetupKey(key) };
}

/** Compares in constant time: both sides are 32-byte digests. */
export function setupKeyMatches(given: string, expectedHash: string): boolean {
  const a = Buffer.from(hashSetupKey(given), 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * A short name for the current key, kept in the audit log: it counts the key's wrong tries and
 * marks it used. A new key gets a new name, so its count starts at zero. It is derived from the
 * hash, so the log never holds the hash itself.
 */
export const setupKeyId = (expectedHash: string): string =>
  createHash('sha256').update(`vp-setup-key-id:${expectedHash}`, 'utf8').digest('hex').slice(0, 16);
