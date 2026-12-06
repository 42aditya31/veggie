import type { z } from 'zod';

import { fieldInvalid } from './errors';

/** A list cursor: the last row's sort values, opaque to the website (13 §4). */
export const encodeCursor = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Reads a cursor this API made; anything else answers "Refresh and try again." */
export function decodeCursor<T>(schema: z.ZodType<T>, cursor: string): T {
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
  } catch {
    throw fieldInvalid('cursor', 'Refresh and try again.');
  }
}
