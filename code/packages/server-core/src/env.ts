import { z } from 'zod';

/** Thrown by `loadEnv`. `message` lists every problem, one per line, ready to print. */
export class EnvValidationError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

/** Parses the environment once at startup. Every invalid or missing variable is reported together. */
export function loadEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.output<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  return result.data;
}

const postgresUrl = z.url({
  protocol: /^postgres(ql)?$/,
  error: 'must be a postgres:// connection URL',
});

/**
 * Variables both backends need (07 §10.1). Each app extends this with its own (port default,
 * release name, FILES_DIR / MIN_CLIENT_VERSION).
 */
export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Interface to bind. Containers set 0.0.0.0. The local default keeps dev servers off the LAN. */
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: postgresUrl,
  /** HMAC key for session/device tokens: at least 32 random bytes, base64 (07 §10.1). */
  SESSION_PEPPER: z
    .string({ error: 'is required (32+ random bytes, base64)' })
    .refine(
      (v) => Buffer.from(v, 'base64').length >= 32,
      'must decode to at least 32 bytes (base64)',
    ),
  /** Empty string disables GlitchTip (local development). */
  GLITCHTIP_DSN: z.union([z.url(), z.literal('')]).default(''),
  RELEASE: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** The browser origin allowed to call this API, e.g. https://admin.<domain>. */
  PUBLIC_ORIGIN: z.url(),
});

export type ServerEnv = z.output<typeof serverEnvSchema>;
