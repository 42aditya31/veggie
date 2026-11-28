import { serverEnvSchema } from '@vp/server-core';
import { z } from 'zod';

/** admin-api environment (07 §10.1): the shared backend variables plus FILES_DIR. */
export const EnvSchema = serverEnvSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  RELEASE: z.string().min(1).default('admin-api@dev'),
  FILES_DIR: z.string({ error: 'is required (directory for expense bill photos)' }).min(1),
});

export type Env = z.output<typeof EnvSchema>;
