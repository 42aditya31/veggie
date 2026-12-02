import { describe, expect, it } from 'vitest';

import { businessDate, formatDate, formatPayMonth } from '../src';

describe('businessDate', () => {
  it('is the calendar date in India (UTC+05:30)', () => {
    expect(businessDate(new Date('2026-11-30T08:00:00.000Z'))).toBe('2026-11-30');
  });

  it('changes at midnight IST, which is 18:30 UTC the day before', () => {
    expect(businessDate(new Date('2026-11-30T18:29:59.999Z'))).toBe('2026-11-30');
    expect(businessDate(new Date('2026-11-30T18:30:00.000Z'))).toBe('2026-12-01');
  });

  it('rolls over months and years the same way', () => {
    expect(businessDate(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01-01');
    expect(businessDate(new Date('2027-03-31T18:29:59.999Z'))).toBe('2027-03-31');
  });
});

describe('formatPayMonth', () => {
  it('names a pay month the way the screens do', () => {
    expect(formatPayMonth('2026-11-01')).toBe('Nov 2026');
    expect(formatPayMonth('2027-01-01')).toBe('Jan 2027');
  });

  it('refuses anything that is not a date', () => {
    expect(() => formatPayMonth('2026-13-01')).toThrow(RangeError);
    expect(() => formatPayMonth('Nov 2026')).toThrow(RangeError);
  });
});

describe('formatDate', () => {
  it('writes DD-MM-YYYY', () => {
    expect(formatDate('2026-11-22')).toBe('22-11-2026');
  });

  it('refuses anything but YYYY-MM-DD', () => {
    expect(() => formatDate('22-11-2026')).toThrow(RangeError);
  });
});
