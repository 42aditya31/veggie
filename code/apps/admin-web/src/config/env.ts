import { z } from 'zod';

const Bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** 07 §10.1 / 03 §B.2. Parsed once at module load; a failure throws before React renders. */
export const EnvSchema = z.object({
  VITE_API_BASE: z
    .string()
    .regex(/^\/api\/admin\/v1$/)
    .default('/api/admin/v1'),
  VITE_GLITCHTIP_DSN: z.union([z.url(), z.literal('')]).default(''),
  VITE_RELEASE: z.string().min(1).default('admin-web@dev'),
  VITE_API_MOCKS: Bool,
});

export type Env = z.output<typeof EnvSchema>;

export function parseEnv(source: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid admin-web environment:\n${lines.join('\n')}`);
  }
  return result.data;
}

export const env = parseEnv(import.meta.env);
