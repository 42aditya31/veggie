import { serverEnvSchema } from '@vp/server-core';
import { z } from 'zod';

/** pos-api environment (07 §10.1): the shared backend variables plus MIN_CLIENT_VERSION. */
export const EnvSchema = serverEnvSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  RELEASE: z.string().min(1).default('pos-api@dev'),
  MIN_CLIENT_VERSION: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'must be a version like 2026.12.5')
    .default('0.0.0'),
});

export type Env = z.output<typeof EnvSchema>;
