import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { colors } from '../src';

const css = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');

/** camelCase TS key → CSS custom property name: surface2 → --surface-2, lineStrong → --line-strong. */
const toCssVar = (key: string): string =>
  `--${key
    .replace(/([A-Z])/g, '-$1')
    .replace(/(\d+)/g, '-$1')
    .toLowerCase()}`;

describe('tokens.ts mirrors tokens.css', () => {
  it.each(Object.entries(colors))('%s', (key, value) => {
    expect(css).toContain(`${toCssVar(key)}: ${value};`);
  });
});
