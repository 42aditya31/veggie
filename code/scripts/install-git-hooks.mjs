// Installs lefthook Git hooks on `pnpm install` (config: ../lefthook.yml at the repository root).
// Skipped, not failed, in CI or when the workspace is not inside a Git checkout.
import { execFileSync, execSync } from 'node:child_process';

const inGit = (() => {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

if (process.env.CI || !inGit) {
  console.log('[hooks] skipped (CI or not a Git checkout)');
} else {
  execSync('pnpm exec lefthook install', { stdio: 'inherit' });
}
