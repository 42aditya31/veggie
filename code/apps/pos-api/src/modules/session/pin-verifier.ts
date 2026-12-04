import argon2 from 'argon2';

/**
 * Checks a PIN against an Argon2id hash made by the Admin Backend (K4). The POS never hashes,
 * stores or logs a PIN. Always called outside any transaction (14 §6). Tests may inject a fake.
 */
export interface PinVerifier {
  verify(hash: string, pin: string): Promise<boolean>;
}

export const argonPinVerifier: PinVerifier = {
  async verify(hash, pin) {
    try {
      return await argon2.verify(hash, pin);
    } catch {
      // A malformed stored hash never matches.
      return false;
    }
  },
};
