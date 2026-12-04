import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const fontsUrl = new URL('../src/fonts.css', import.meta.url);
const css = existsSync(fontsUrl) ? readFileSync(fontsUrl, 'utf8') : '';
const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];

describe('fonts.css (07 §4: self-hosted, no CDN)', () => {
  it('declares @font-face rules', () => {
    expect(faces.length).toBeGreaterThan(0);
  });

  it.each(['Plus Jakarta Sans', 'Inter', 'JetBrains Mono', 'Noto Sans Devanagari', 'Caveat'])(
    'has the %s family',
    (family) => {
      expect(css).toContain(`font-family: '${family}';`);
    },
  );

  it('uses font-display: swap on every face', () => {
    for (const face of faces) expect(face).toContain('font-display: swap;');
  });

  it('points every url() at a file in the package', () => {
    const urls = [...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map((m) => m[1] ?? '');
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) {
      expect(u).toMatch(/^\.\/fonts\/[\w.-]+\.woff2$/);
      expect(existsSync(new URL(`../src/${u.slice(2)}`, import.meta.url))).toBe(true);
    }
  });

  it('loads nothing from the network', () => {
    expect(css).not.toMatch(/https?:/);
  });
});
