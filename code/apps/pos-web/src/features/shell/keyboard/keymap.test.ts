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
  searchFocused: false,
  modal: 'none',
  weightSource: null,
  panel: 'none',
  history: 'closed',
  pinBlock: false,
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
    expect(resolveKey(key('Escape'), snap())).toEqual({ type: 'billingEscape' });
  });

  it('leaves modified keys alone on sign-in', () => {
    expect(resolveKey(key('1', { ctrlKey: true }), snap({ screen: 'signIn' }))).toBeNull();
  });
});

describe('resolveKey — M2 rows (05 §B.11.2 priorities 2, 8, 9, 10)', () => {
  const billing = (over: Partial<KeySnapshot> = {}) => snap({ screen: 'billing', ...over });

  it('2: the customer modal takes Esc, Enter, and digits unless the name field has focus', () => {
    const s = billing({ modal: 'customerMobile' });
    expect(resolveKey(key('Escape'), s)).toEqual({ type: 'customerClose' });
    expect(resolveKey(key('Enter'), s)).toEqual({ type: 'customerSave' });
    expect(resolveKey(key('9'), s)).toEqual({ type: 'customerDigit', digit: '9' });
    expect(resolveKey(key('Backspace'), s)).toEqual({ type: 'customerBackspace' });
    expect(resolveKey(key('9'), { ...s, typing: true })).toBeNull();
    expect(resolveKey(key('Backspace'), { ...s, typing: true })).toBeNull();
  });

  it('2 wins over the payment panel underneath (I3)', () => {
    expect(
      resolveKey(key('Escape'), billing({ modal: 'customerMobile', panel: 'payment' })),
    ).toEqual({ type: 'customerClose' });
  });

  it('8: the weight modal takes digits, ".", Backspace, Enter, Esc; T and R only from the scale', () => {
    const manual = billing({ modal: 'weightEntry', weightSource: 'manual' });
    expect(resolveKey(key('5'), manual)).toEqual({ type: 'weightKey', key: '5' });
    expect(resolveKey(key('.'), manual)).toEqual({ type: 'weightKey', key: '.' });
    expect(resolveKey(key('Backspace'), manual)).toEqual({ type: 'weightBackspace' });
    expect(resolveKey(key('Enter'), manual)).toEqual({ type: 'weightAdd' });
    expect(resolveKey(key('Escape'), manual)).toEqual({ type: 'weightClose' });
    expect(resolveKey(key('t'), manual)).toBeNull();
    const scale = { ...manual, weightSource: 'scale' as const };
    expect(resolveKey(key('t'), scale)).toEqual({ type: 'weightTare' });
    expect(resolveKey(key('R'), scale)).toEqual({ type: 'weightReweigh' });
  });

  it('9: the payment panel takes Esc, Enter, Alt+1–3, digits and Backspace', () => {
    const p = billing({ panel: 'payment' });
    expect(resolveKey(key('Escape'), p)).toEqual({ type: 'paymentBack' });
    expect(resolveKey(key('Enter'), p)).toEqual({ type: 'paymentComplete' });
    expect(resolveKey(key('2', { altKey: true }), p)).toEqual({ type: 'paymentMode', mode: 'upi' });
    expect(resolveKey(key('3', { altKey: true }), p)).toEqual({
      type: 'paymentMode',
      mode: 'split',
    });
    expect(resolveKey(key('5'), p)).toEqual({ type: 'paymentDigit', digit: '5' });
    expect(resolveKey(key('Backspace'), p)).toEqual({ type: 'paymentBackspace' });
    expect(resolveKey(key('F12'), p)).toBeNull();
    expect(resolveKey(key('1', { altKey: true, repeat: true }), p)).toBeNull();
  });

  it('3: on sale complete any key except a modifier starts the new bill', () => {
    const s = billing({ panel: 'saleComplete' });
    expect(resolveKey(key('a'), s)).toEqual({ type: 'newBill' });
    expect(resolveKey(key('F6'), s)).toEqual({ type: 'newBill' });
    expect(resolveKey(key('Shift'), s)).toBeNull();
    expect(resolveKey(key('Control'), s)).toBeNull();
  });

  it('10: billing function keys', () => {
    expect(resolveKey(key('F2'), billing())).toEqual({ type: 'focusSearch' });
    expect(resolveKey(key('F4'), billing())).toEqual({ type: 'openCustomer' });
    expect(resolveKey(key('F8'), billing())).toEqual({
      type: 'toast',
      text: 'Hold bill: next build',
    });
    expect(resolveKey(key('F9'), billing())).toEqual({
      type: 'toast',
      text: 'Discount: next build',
    });
    expect(resolveKey(key('F12'), billing())).toEqual({ type: 'pay' });
    expect(resolveKey(key('Escape'), billing())).toEqual({ type: 'billingEscape' });
  });

  it('10: Delete removes the selected line only when not typing; Enter in search adds the first result', () => {
    expect(resolveKey(key('Delete'), billing())).toEqual({ type: 'removeSelected' });
    expect(resolveKey(key('Delete'), billing({ typing: true }))).toBeNull();
    expect(resolveKey(key('Enter'), billing({ typing: true, searchFocused: true }))).toEqual({
      type: 'searchEnter',
    });
    expect(resolveKey(key('Enter'), billing())).toBeNull();
    expect(resolveKey(key('F12', { repeat: true }), billing())).toBeNull();
  });
});

describe('resolveKey — Bill history rows (05 §B.11.2 priorities 5, 6, 7)', () => {
  const b = (over: Partial<KeySnapshot> = {}) => snap({ screen: 'billing', ...over });

  it('7: F6 opens Bill history from billing, over the weight modal and the payment panel', () => {
    expect(resolveKey(key('F6'), b())).toEqual({ type: 'historyOpen' });
    expect(resolveKey(key('F6'), b({ modal: 'weightEntry', weightSource: 'manual' }))).toEqual({
      type: 'historyOpen',
    });
    expect(resolveKey(key('F6'), b({ panel: 'payment' }))).toEqual({ type: 'historyOpen' });
  });

  it('6: viewing — Esc or F6 close, E edits unless typing, other keys stay out of the panels below', () => {
    const v = b({ history: 'view', panel: 'payment' });
    expect(resolveKey(key('Escape'), v)).toEqual({ type: 'historyClose' });
    expect(resolveKey(key('F6'), v)).toEqual({ type: 'historyClose' });
    expect(resolveKey(key('e'), v)).toEqual({ type: 'historyEdit' });
    expect(resolveKey(key('E'), { ...v, typing: true })).toBeNull();
    expect(resolveKey(key('5'), v)).toBeNull();
    expect(resolveKey(key('Enter'), v)).toBeNull();
  });

  it('5: editing — Esc cancels, Enter saves, digits go to the PIN only when its block shows', () => {
    const e = b({ history: 'edit' });
    expect(resolveKey(key('Escape'), e)).toEqual({ type: 'editCancel' });
    expect(resolveKey(key('Enter'), e)).toEqual({ type: 'editSave' });
    expect(resolveKey(key('4'), e)).toBeNull();
    expect(resolveKey(key('4'), { ...e, pinBlock: true })).toEqual({
      type: 'editPinDigit',
      digit: '4',
    });
    expect(resolveKey(key('Backspace'), { ...e, pinBlock: true })).toEqual({
      type: 'editPinBackspace',
    });
    expect(resolveKey(key('F6'), e)).toBeNull();
  });
});
