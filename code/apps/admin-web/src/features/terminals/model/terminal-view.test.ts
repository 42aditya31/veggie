import type { CashierRow, TerminalRow } from '@vp/admin-contracts';
import { posAdminFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  assignConfirm,
  assignOptions,
  counterChipLabel,
  deviceLine,
  kpiCards,
  lastBillLabel,
  lockConfirm,
  signedInSub,
  terminalStatus,
} from './terminal-view';

const [billing, fresh] = posAdminFixtures.terminals.items;
const [pooja, ravi] = posAdminFixtures.cashiers.items;
if (billing === undefined || fresh === undefined || pooja === undefined || ravi === undefined) {
  throw new Error('fixtures');
}
const now = new Date('2026-12-02T07:00:00.000Z');
const t = (over: Partial<TerminalRow>): TerminalRow => ({ ...billing, ...over });
const c = (over: Partial<CashierRow>): CashierRow => ({ ...pooja, ...over });

describe('terminal card labels (03 C.15)', () => {
  it('status chip per server status', () => {
    expect(terminalStatus('billing')).toEqual({ label: 'Billing', tone: 'success' });
    expect(terminalStatus('idle')).toEqual({ label: 'Idle', tone: 'neutral' });
    expect(terminalStatus('offline')).toEqual({ label: 'Offline', tone: 'neutral' });
    expect(terminalStatus('locked')).toEqual({ label: 'Locked', tone: 'danger' });
  });

  it('signed-in line: code and since (IST clock)', () => {
    expect(
      signedInSub({
        cashierCode: 'CSH-001',
        shortName: 'Pooja',
        name: 'Pooja Sharma',
        since: '2026-12-02T03:15:00.000Z',
      }),
    ).toBe('CSH-001 · since 8:45 AM');
  });

  it('last bill: relative, or a dash', () => {
    expect(lastBillLabel(t({ lastBillAt: '2026-12-02T06:58:00.000Z' }), now)).toBe('2 min ago');
    expect(lastBillLabel(t({ lastBillAt: null }), now)).toBe('—');
  });

  it('device line: label plus paired status', () => {
    expect(deviceLine(t({ deviceLastSeenAt: '2026-12-02T06:59:40.000Z' }), now)).toBe(
      'Windows PC · 80 mm USB printer · Device paired · seen just now',
    );
    expect(deviceLine(fresh, now)).toBe('Not paired yet · No device paired');
  });

  it('assigned cashier options: active cashiers, with the counter they are on elsewhere', () => {
    const elsewhere = c({
      code: 'CSH-004',
      shortName: 'Meena',
      assignedTerminal: { code: 'POS-02', name: 'Counter 2' },
    });
    const disabled = c({ code: 'CSH-009', shortName: 'Old', active: false });
    expect(assignOptions(billing, [pooja, elsewhere, disabled])).toEqual([
      { value: '', label: '— No cashier —' },
      { value: 'CSH-001', label: 'Pooja · CSH-001' },
      { value: 'CSH-004', label: 'Meena · CSH-004 (on Counter 2)' },
    ]);
  });

  it('counter chip in Create cashier says whom it replaces', () => {
    expect(counterChipLabel(billing)).toBe('Counter 1 · replaces Pooja');
    expect(counterChipLabel(fresh)).toBe('Counter 3');
  });
});

describe('confirmations (03 C.18.2)', () => {
  it('lock: says who is signed out', () => {
    expect(lockConfirm(billing)).toEqual({
      title: 'Lock Counter 1?',
      body: 'Pooja is signed out now and nobody can sign in on this counter until you unlock it.',
      confirmLabel: 'Lock',
      tone: 'danger',
    });
    expect(lockConfirm(fresh).body).toBe('Nobody can sign in on this counter until you unlock it.');
  });

  it('assigning asks only when it ends a live session', () => {
    const free = t({ signedIn: null });
    expect(assignConfirm(free, 'CSH-005', [ravi])).toBeNull();
    // Pooja is signed in here; giving the counter to Ravi signs her out.
    expect(assignConfirm(billing, 'CSH-005', [ravi])).toEqual({
      title: 'Assign Ravi to Counter 1?',
      body: 'Pooja is signed out of Counter 1.',
      confirmLabel: 'Assign',
      tone: 'primary',
    });
    // Ravi is billing on Counter 2: he is signed out there.
    const busy = c({
      code: 'CSH-005',
      shortName: 'Ravi',
      counterNow: { terminalCode: 'POS-02', terminalName: 'Counter 2' },
    });
    expect(assignConfirm(free, 'CSH-005', [busy])?.body).toBe('Ravi is signed out of Counter 2.');
    expect(assignConfirm(billing, 'CSH-005', [busy])?.body).toBe(
      'Pooja is signed out of Counter 1. Ravi is signed out of Counter 2.',
    );
    // The same cashier again: nothing ends.
    expect(assignConfirm(billing, 'CSH-001', [pooja])).toBeNull();
  });

  it('clearing asks only when someone is signed in', () => {
    expect(assignConfirm(billing, null, [])).toEqual({
      title: 'Clear Counter 1?',
      body: 'Pooja is signed out of Counter 1.',
      confirmLabel: 'Clear',
      tone: 'danger',
    });
    expect(assignConfirm(fresh, null, [])).toBeNull();
  });
});

describe('KPI cards', () => {
  it('reads the two summaries', () => {
    expect(kpiCards(posAdminFixtures.terminals.summary, posAdminFixtures.cashiers.summary)).toEqual(
      [
        { label: 'Terminals online', value: '1 of 2', sub: '1 billing now', tone: 'default' },
        { label: 'Cashier accounts', value: '2', sub: '1 on duty · 0 disabled', tone: 'default' },
        {
          label: 'Counter sales today',
          value: '₹12,540',
          sub: '42 bills across all counters',
          tone: 'default',
        },
        { label: 'Bill edits today', value: '1', sub: '₹40 refunded to customers', tone: 'amber' },
      ],
    );
  });
});
