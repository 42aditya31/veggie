// Startup smoke test for a built API (run from the app folder after `build`):
// loads dist/main.js with an empty environment and expects the readable env-validation error.
// This proves that every bundled module and every external npm dependency resolves, which
// catches a dependency missing from the app's package.json before it reaches the VPS.
import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['dist/main.js'], {
  env: { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '' },
  encoding: 'utf8',
  timeout: 20_000,
});
const output = `${result.stdout}${result.stderr}`;
if (result.status === 1 && output.includes('Invalid environment configuration')) {
  console.log('✔ dist/main.js loads and rejects an empty environment with a readable error');
} else {
  console.error(`✖ unexpected startup result (exit ${String(result.status)}):\n${output}`);
  process.exit(1);
}
