import { z } from 'zod';

const Bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/** 05 §B.2.3 / 07 §10.1. Parsed once at module load; a failure throws before React renders. */
export const EnvSchema = z.object({
  VITE_API_BASE: z.string().startsWith('/').default('/api/pos/v1'),
  VITE_GLITCHTIP_DSN: z.union([z.url(), z.literal('')]).default(''), // '' = GlitchTip disabled
  VITE_RELEASE: z.string().min(1).default('pos-web@dev'),
  VITE_API_MOCKS: Bool,
  VITE_ENABLE_DEMO_SCALE: Bool,
});

export type Env = z.output<typeof EnvSchema>;

export function parseEnv(source: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid pos-web environment:\n${lines.join('\n')}`);
  }
  return result.data;
}

export const env = parseEnv(import.meta.env);

/** Hardware fakes and mocks are allowed only outside production builds (05 §D.3). */
export const HW_FAKES_ALLOWED = import.meta.env.MODE !== 'production';
