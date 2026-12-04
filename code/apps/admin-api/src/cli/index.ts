// Server commands (04 §B.1, §D.7; 02 §6.1).
//   Development: pnpm --filter @vp/admin-api cli <command> …
//   Production:  node dist/cli.js <command> …  (inside the admin-api container, 12 §9)
import { createLogger, loadEnv } from '@vp/server-core';

import { EnvSchema } from '../config/env';
import { createContainer } from '../container';
import { runCli } from './run';

const code = await runCli(process.argv.slice(2), {
  io: { input: process.stdin, output: process.stdout, error: process.stderr },
  connect: () => {
    const env = loadEnv(EnvSchema);
    const container = createContainer(env, {
      logger: createLogger({ name: 'admin-api-cli', level: 'warn' }),
    });
    return { staff: container.staff, close: () => container.db.destroy() };
  },
});
process.exit(code);
