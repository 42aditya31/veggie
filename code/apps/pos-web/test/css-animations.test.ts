import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(join(dir, e.name))
      : e.name.endsWith('.module.css')
        ? [join(dir, e.name)]
        : [],
  );

/**
 * CSS Modules rename a keyframe used in a module, so `animation: vpFade …` points at a name that
 * does not exist and nothing animates. The keyframes are global (@vp/ui-tokens, global.css):
 * modules must reference them as `global(vpFade)`.
 */
describe('module CSS uses the global keyframes', () => {
  it('never names a vp* keyframe without global()', () => {
    const bare = walk(join(__dirname, '..', 'src')).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => /animation(-name)?:\s*vp[A-Z]/.test(line))
        .map((line) => `${file.split('src')[1] ?? file}: ${line.trim()}`),
    );
    expect(bare).toEqual([]);
  });
});
