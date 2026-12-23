import { serverEnvSchema } from '@vp/server-core';
import { z } from 'zod';

/**
 * admin-api environment (07 §10.1): the shared backend variables plus FILES_DIR and the owner
 * setup key hash (spec 17 §2: empty = PIN reset with a key is off).
 */
export const EnvSchema = serverEnvSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  RELEASE: z.string().min(1).default('admin-api@dev'),
  FILES_DIR: z.string({ error: 'is required (directory for expense bill photos)' }).min(1),
  OWNER_RECOVERY_KEY_HASH: z
    .string()
    .default('')
    .transform((value) => value.trim().toLowerCase())
    .pipe(
      z.union([
        z.literal(''),
        z
          .string()
          .regex(/^[0-9a-f]{64}$/, 'must be the 64-character hash `cli recovery-key` prints'),
      ]),
    ),
});

export type Env = z.output<typeof EnvSchema>;
