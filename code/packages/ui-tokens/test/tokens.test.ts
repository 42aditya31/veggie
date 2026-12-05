import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  colors,
  controlHeights,
  durations,
  easings,
  posControlHeights,
  radii,
  shadows,
  space,
  zIndex,
} from '../src';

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

  const groups = [
    ['z-', zIndex],
    ['dur-', durations],
    ['ease-', easings],
    ['r-', radii],
    ['space-', space],
    ['shadow-', shadows],
    ['control-', controlHeights],
  ] as const;

  for (const [prefix, group] of groups) {
    it.each(Object.entries(group))(`${prefix}%s`, (key, value) => {
      expect(css).toContain(
        `--${prefix}${key.replace(/([A-Z])/g, '-$1').toLowerCase()}: ${value};`,
      );
    });
  }
});

describe('scales (03 C.1)', () => {
  it('has the 4-pt spacing scale 1…10', () => {
    expect(Object.values(space)).toEqual([
      '4px',
      '8px',
      '12px',
      '16px',
      '20px',
      '24px',
      '32px',
      '40px',
      '48px',
      '64px',
    ]);
  });

  it('has the z-index ladder 5/30/40/41/50/51/60/80/90', () => {
    expect(Object.values(zIndex)).toEqual(['5', '30', '40', '41', '50', '51', '60', '80', '90']);
  });
});

describe('motion', () => {
  it.each([
    'vpFade',
    'vpPage',
    'vpDrawer',
    'vpDialog',
    'vpToast',
    'vpSlideDown',
    'vpSpin',
    'vpDraw',
    'vpFill',
    'vpSway',
    'vpRise',
    'vpWipe',
    'vpShine',
    'vpPop',
    'vpShakeA',
    'vpShakeB',
    'vpFlashA',
    'vpFlashB',
    'vpLeaf',
    'vpGrowY',
  ])('defines @keyframes %s', (name) => {
    expect(css).toMatch(new RegExp(`@keyframes ${name} {`));
  });

  it('shortens animations and transitions under reduced motion', () => {
    const block = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    expect(block).toContain('animation-duration: 1ms !important;');
    expect(block).toContain('transition-duration: 120ms !important;');
  });
});

describe('POS density (07 §4, 05 §C.0)', () => {
  const block = /\[data-density='pos'\]\s*\{([^}]*)\}/.exec(css.replace(/"/g, "'"))?.[1] ?? '';

  it('caps the transitions that gate input at 120 ms, linear', () => {
    expect(block).toContain('--dur-fast: 100ms;');
    expect(block).toContain('--dur-base: 120ms;');
    expect(block).toContain('--dur-medium: 120ms;');
    for (const ease of ['standard', 'decelerate', 'accelerate']) {
      expect(block).toContain(`--ease-${ease}: linear;`);
    }
  });

  it.each(Object.entries(posControlHeights))('has the POS control height %s', (key, value) => {
    expect(block).toContain(`--control-${key}: ${value};`);
  });

  it('has the design one-off colours as named tokens (07 §4)', () => {
    expect(colors.editChanged).toBe('#fffdf5');
    expect(colors.emptyIcon).toBe('#c2ccc6');
    expect(colors.onPrimaryMuted).toBe('#cde8d7');
  });
});
