import type { ProductUnit } from '@vp/admin-contracts';
import { describe, expect, it } from 'vitest';

import { formatAgo, formatQty, parseAmountInput, parseInrInput, unitLabel } from './format';

// 2026-12-04 15:00 IST
const now = new Date('2026-12-04T09:30:00Z');
const minus = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('formatAgo (03 C.9 relative time rule)', () => {
  it('says "just now" under a minute', () => {
    expect(formatAgo(minus(20_000), now)).toBe('just now');
  });

  it('says "just now" for an instant slightly in the future (clock skew)', () => {
    expect(formatAgo(new Date(now.getTime() + 5_000), now)).toBe('just now');
  });

  it('counts minutes under an hour', () => {
    expect(formatAgo(minus(59 * MIN), now)).toBe('59 min ago');
    expect(formatAgo(minus(MIN), now)).toBe('1 min ago');
  });

  it('counts hours and minutes under 24 h', () => {
    expect(formatAgo(minus(2 * HOUR + 5 * MIN), now)).toBe('2 h 5 m ago');
    expect(formatAgo(minus(23 * HOUR + 59 * MIN), now)).toBe('23 h 59 m ago');
  });

  it('accepts the ISO string of the wire format', () => {
    expect(formatAgo(minus(3 * MIN).toISOString(), now)).toBe('3 min ago');
  });

  it('says "Yesterday" for the previous business date beyond 24 h', () => {
    // 2026-12-03 00:30 IST
    expect(formatAgo(new Date('2026-12-02T19:00:00Z'), now)).toBe('Yesterday');
  });

  it('shows DD-MM-YYYY of the business date for older instants', () => {
    // 2026-12-01T20:00Z is 2026-12-02 01:30 IST
    expect(formatAgo(new Date('2026-12-01T20:00:00Z'), now)).toBe('02-12-2026');
  });
});

describe('parseInrInput (03 B.9 money input)', () => {
  it('reads rupees with up to 2 decimals as paise', () => {
    expect(parseInrInput('28')).toBe(2_800);
    expect(parseInrInput('28.5')).toBe(2_850);
    expect(parseInrInput('28.05')).toBe(2_805);
    expect(parseInrInput('0.5')).toBe(50);
  });

  it('strips the rupee sign, spaces and Indian grouping', () => {
    expect(parseInrInput('₹ 1,200.50')).toBe(120_050);
    expect(parseInrInput(' 1,00,000 ')).toBe(10_000_000);
  });

  it('accepts a trailing dot while typing', () => {
    expect(parseInrInput('28.')).toBe(2_800);
  });

  it('gives null for blank, zero, junk, too many decimals or above the maximum', () => {
    for (const text of ['', '  ', '0', '0.00', 'abc', '1.234', '-5', '1e3', '.5', '100001']) {
      expect(parseInrInput(text)).toBeNull();
    }
  });
});

describe('parseAmountInput (salaries, advances, expenses)', () => {
  it('reads rupees like parseInrInput but without the unit-cost cap', () => {
    expect(parseAmountInput('1,25,000')).toBe(12_500_000);
    expect(parseAmountInput('4000.5')).toBe(400_050);
    for (const text of ['', '0', 'abc', '1.234', '1234567890']) {
      expect(parseAmountInput(text)).toBeNull();
    }
  });
});

describe('unitLabel and formatQty', () => {
  it('labels units as the price grid does (gram-sold items count in kg)', () => {
    const units: ProductUnit[] = ['kg', 'g', 'piece', 'bunch', 'dozen', 'packet'];
    expect(units.map(unitLabel)).toEqual(['kg', 'kg', 'pc', 'bunch', 'dozen', 'pkt']);
  });

  it('formats a milli-unit quantity with its label', () => {
    expect(formatQty(18_500, 'kg')).toBe('18.5 kg');
    expect(formatQty(250, 'g')).toBe('0.25 kg');
    expect(formatQty(12_000, 'piece')).toBe('12 pc');
    expect(formatQty(-2_000, 'bunch')).toBe('-2 bunch');
  });
});
