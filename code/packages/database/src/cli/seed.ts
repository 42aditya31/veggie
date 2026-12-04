// Seed CLI (14 §8). Usage: seed.ts required
// Runs as vp_migrator (acting as vp_owner), in one transaction. The demo seed (prototype sample
// data, never in production) is added together with its data.
import { z } from 'zod';

import { seedRequired } from '../../seeds/required';
import { createDb } from '../client';

const EnvSchema = z.object({
  MIGRATION_DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error:
      'MIGRATION_DATABASE_URL must be a postgres:// URL for role vp_migrator (see .env.example)',
  }),
});

const describeError = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e);

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const [set] = process.argv.slice(2);
if (set !== 'required') fail('Usage: seed.ts required');

const env = EnvSchema.safeParse(process.env);
if (!env.success) fail(env.error.issues.map((issue) => issue.message).join('; '));

const db = createDb({
  connectionString: env.data.MIGRATION_DATABASE_URL,
  applicationName: 'vp-seed',
  max: 1,
});
let failure: unknown;
try {
  await db.transaction().execute((trx) => seedRequired(trx));
} catch (error) {
  failure = error;
} finally {
  await db.destroy();
}
if (failure !== undefined) fail(describeError(failure));
console.log('✔ required seed');
