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

/** Shortest key accepted: 32 characters (`openssl rand -base64 32` gives 44). */
export const PLATFORM_KEY_MIN_LENGTH = 32;

/** Two keys at most: the current one and, while you change it, the next one (spec 17 §3.4). */
export const PLATFORM_KEY_MAX_COUNT = 2;

/**
 * `PLATFORM_KEYS`: comma-separated keys, empty or missing = the check is off (local
 * development and tests). Production must set at least one (requirePlatformKeys, platform-key.ts).
 */
export const platformKeysEnv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((key) => key.trim())
      .filter((key) => key !== ''),
  )
  .pipe(
    z
      .array(
        z
          .string()
          .min(
            PLATFORM_KEY_MIN_LENGTH,
            `each key must be at least ${PLATFORM_KEY_MIN_LENGTH} characters`,
          ),
      )
      .max(PLATFORM_KEY_MAX_COUNT, `at most ${PLATFORM_KEY_MAX_COUNT} keys (current and next)`),
  );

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
  /** Keys nginx adds as X-VP-Platform-Key (spec 17 §3). Empty = check off; production needs one. */
  PLATFORM_KEYS: platformKeysEnv,
});

export type ServerEnv = z.output<typeof serverEnvSchema>;
