import { createHash, createHmac, randomBytes } from 'node:crypto';

/** 256 random bits for a cookie (06 §B.7). */
export const randomToken = (): string => randomBytes(32).toString('base64url');

/** What the database keeps of a cookie token: HMAC-SHA256 with SESSION_PEPPER (06 §B.7). */
export const createTokenHasher =
  (pepper: Buffer) =>
  (token: string): Buffer =>
    createHmac('sha256', pepper).update(token).digest();

export type TokenHasher = ReturnType<typeof createTokenHasher>;

/**
 * A pairing code's stored hash (K3): SHA-256 of the normalised code. Short-lived and single-use,
 * so it needs no pepper. Must equal what the Admin Backend stores.
 */
export const pairingCodeHash = (normalisedCode: string): Buffer =>
  createHash('sha256').update(normalisedCode).digest();
