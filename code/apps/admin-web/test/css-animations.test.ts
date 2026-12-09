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
 * CSS Modules rename a keyframe named in a module, so `animation: vpPage …` points at a name that
 * does not exist and nothing animates (seen in the built CSS: `_vpPage_upttw_316`). The shared
 * keyframes live in @vp/ui-tokens, outside any module: modules must name them `global(vpPage)`.
 * A keyframe the same module defines itself (States' vpBreathe) is renamed alike and is fine.
 */
describe('module CSS uses the global keyframes', () => {
  it('never names a shared vp* keyframe without global()', () => {
    const bare = walk(join(__dirname, '..', 'src')).flatMap((file) => {
      const css = readFileSync(file, 'utf8');
      const local = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
      return css
        .split('\n')
        .filter((line) => /^\s*animation(-name)?\s*:/.test(line))
        .flatMap((line) =>
          [...line.matchAll(/(?<![\w(-])(vp[A-Z][\w-]*)/g)]
            .map((m) => m[1] ?? '')
            .filter((name) => !local.has(name))
            .map((name) => `${file.split('src')[1] ?? file}: ${name} in "${line.trim()}"`),
        );
    });
    expect(bare).toEqual([]);
  });
});
