import { createHash, randomInt } from 'node:crypto';

import { PAIRING_CODE_ALPHABET } from '@vp/admin-contracts';
import { redaction } from '@vp/server-core';
import type { RouteShorthandOptions } from 'fastify';

/**
 * A one-time code for pairing a counter device (04 #75): eight easy-to-read characters, shown as
 * `K7QM-3XTP`. `random` is replaced in tests.
 */
export function generatePairingCode(random: (max: number) => number = randomInt): string {
  const pick = () => PAIRING_CODE_ALPHABET[random(PAIRING_CODE_ALPHABET.length)] ?? 'A';
  const letters = Array.from({ length: 8 }, pick).join('');
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** Only the hash is stored (K6); the dash is for reading and is left out of it. */
export const pairingCodeHash = (code: string): Buffer =>
  createHash('sha256').update(code.replace('-', '')).digest();

const hidden = redaction({ mobileEnd: true });

/** The log of a pairing route: whatever else is hidden, and any `code` one level down (04 §B.10). */
export const pairingLogger: NonNullable<RouteShorthandOptions['childLoggerFactory']> = (
  logger,
  bindings,
  options,
) =>
  logger.child(bindings, { ...options, redact: { ...hidden, paths: [...hidden.paths, '*.code'] } });
