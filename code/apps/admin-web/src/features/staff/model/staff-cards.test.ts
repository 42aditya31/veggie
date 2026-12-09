import { staffFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { deactivateConfirm, resetPinConfirm, staffCards } from './staff-cards';

const O = staffFixtures.overview;
const at = (iso: string) => new Date(iso);
const sunita = O.backOffice[1];
if (sunita === undefined) throw new Error('fixture');

describe('staff cards (03 C.16)', () => {
  it('back office and counter staff, in that order', () => {
    const cards = staffCards(O, at('2026-12-02T06:03:00.000Z'));
    expect(cards.map((c) => [c.name, c.roleLine, c.mobile, c.presence])).toEqual([
      ['Anil Shah', 'Owner', '+91 98200 12345', { text: 'Online now', online: true }],
      [
        'Sunita Rao',
        'Manager · EMP-004',
        '+91 98200 22331',
        { text: 'Never signed in', online: false },
      ],
      ['Ramesh Patel', 'Cashier · Counter 1', null, { text: 'Billing now', online: true }],
      ['Pooja Sharma', 'Cashier', null, { text: 'Not billing', online: false }],
    ]);
  });

  it('presence: online within 5 minutes, else relative', () => {
    const owner = staffCards(O, at('2026-12-02T06:12:00.000Z'))[0];
    expect(owner?.presence).toEqual({ text: '12 min ago', online: false });
  });

  it('only an active manager has actions; a deactivated one says so', () => {
    const cards = staffCards(O, at('2026-12-02T06:03:00.000Z'));
    expect(cards.map((c) => c.managerId)).toEqual([null, 2, null, null]);
    const off = staffCards(
      { ...O, backOffice: [{ ...sunita, active: false }] },
      at('2026-12-02T06:03:00.000Z'),
    )[0];
    expect(off).toMatchObject({
      managerId: null,
      presence: { text: 'Login deactivated', online: false },
    });
  });

  it('confirmations (03 C.18.2)', () => {
    expect(resetPinConfirm('Sunita Rao')).toEqual({
      title: "Reset Sunita Rao's PIN?",
      body: 'Sunita Rao is signed out of the back office everywhere and must sign in with the new PIN.',
      confirmLabel: 'Reset PIN',
      tone: 'primary',
    });
    expect(deactivateConfirm('Sunita Rao')).toEqual({
      title: "Deactivate Sunita Rao's login?",
      body: "Sunita Rao is signed out and can't sign in to the back office. This can't be undone in this version.",
      confirmLabel: 'Deactivate',
      tone: 'danger',
    });
  });
});
