import { describe, expect, it } from 'vitest';

import { type KeySnapshot, resolveKey } from './keymap';

const key = (
  k: string,
  extra: Partial<{ repeat: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {},
) => ({
  key: k,
  repeat: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...extra,
});
const snap = (over: Partial<KeySnapshot> = {}): KeySnapshot => ({
  blocking: false,
  screen: 'billing',
  popoverOpen: false,
  typing: false,
  ...over,
});

describe('resolveKey (05 §B.11.2)', () => {
  it('0: the connectivity block takes Enter as "Try again" and swallows every other key', () => {
    expect(resolveKey(key('Enter'), snap({ blocking: true }))).toEqual({
      type: 'connectivityRetry',
    });
    expect(resolveKey(key('5'), snap({ blocking: true, screen: 'signIn' }))).toEqual({
      type: 'swallow',
    });
    expect(resolveKey(key('Escape'), snap({ blocking: true }))).toEqual({ type: 'swallow' });
  });

  it('1: Enter pairs on the pairing screen; other keys stay with the input', () => {
    expect(resolveKey(key('Enter'), snap({ screen: 'pairing', typing: true }))).toEqual({
      type: 'pair',
    });
    expect(resolveKey(key('A'), snap({ screen: 'pairing', typing: true }))).toBeNull();
  });

  it('4: digits, Backspace and Enter drive the sign-in PIN', () => {
    expect(resolveKey(key('7'), snap({ screen: 'signIn' }))).toEqual({
      type: 'pinDigit',
      digit: '7',
    });
    expect(resolveKey(key('Backspace'), snap({ screen: 'signIn' }))).toEqual({
      type: 'pinBackspace',
    });
    expect(resolveKey(key('Enter'), snap({ screen: 'signIn' }))).toEqual({ type: 'signIn' });
    expect(resolveKey(key('x'), snap({ screen: 'signIn' }))).toBeNull();
  });

  it('ignores a held Enter (no double submission)', () => {
    expect(resolveKey(key('Enter', { repeat: true }), snap({ screen: 'signIn' }))).toBeNull();
    expect(resolveKey(key('Enter', { repeat: true }), snap({ screen: 'pairing' }))).toBeNull();
  });

  it('Esc closes an open popover on billing', () => {
    expect(resolveKey(key('Escape'), snap({ popoverOpen: true }))).toEqual({
      type: 'closePopover',
    });
    expect(resolveKey(key('Escape'), snap())).toBeNull();
  });

  it('leaves modified keys alone on sign-in', () => {
    expect(resolveKey(key('1', { ctrlKey: true }), snap({ screen: 'signIn' }))).toBeNull();
  });
});
