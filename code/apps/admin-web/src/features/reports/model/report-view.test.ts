import { reportsFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  barLabel,
  dailyKpis,
  dayLabel,
  deltaSub,
  paymentKpis,
  rangeDates,
  wastageKpis,
} from './report-view';

const R = reportsFixtures;

describe('ranges (03 C.12, OD-37)', () => {
  it('today, last 7 days, this month', () => {
    expect(rangeDates('today', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(rangeDates('7d', '2026-12-09')).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(rangeDates('7d', '2026-12-02')).toEqual({ from: '2026-11-26', to: '2026-12-02' });
    expect(rangeDates('month', '2026-12-09')).toEqual({ from: '2026-12-01', to: '2026-12-09' });
  });

  it('day labels: "Today", the day number in a month, else "Wed 2"', () => {
    expect(dayLabel('2026-12-02', '2026-12-02', '7d')).toBe('Today');
    expect(dayLabel('2026-12-01', '2026-12-02', '7d')).toBe('Tue 1');
    expect(dayLabel('2026-11-30', '2026-12-02', '7d')).toBe('Mon 30');
    expect(dayLabel('2026-12-01', '2026-12-09', 'month')).toBe('1');
  });

  it('bar labels in thousands', () => {
    expect(barLabel(1_240_000)).toBe('12.4k');
    expect(barLabel(1_100_000)).toBe('11k');
    expect(barLabel(0)).toBe('0');
  });

  it('change vs the previous period, by range', () => {
    expect(deltaSub(6, '7d')).toBe('▲ 6% vs previous week');
    expect(deltaSub(-3, 'today')).toBe('▼ 3% vs yesterday');
    expect(deltaSub(0, 'month')).toBe('▲ 0% vs previous period');
    expect(deltaSub(null, '7d')).toBeNull();
  });
});

describe('KPI cards', () => {
  it('daily sales', () => {
    expect(dailyKpis(R.dailySales, '7d', '2026-12-02')).toEqual([
      { label: 'Sales · 7 days', value: '₹23,400', sub: '▲ 6% vs previous week', tone: 'default' },
      { label: 'Bills', value: '117', sub: 'counter bills', tone: 'default' },
      { label: 'Average bill', value: '₹200', sub: 'per bill', tone: 'default' },
      { label: 'Best day', value: 'Today', sub: '₹12,400', tone: 'default' },
    ]);
  });

  it('payment modes', () => {
    expect(paymentKpis(R.paymentModes)).toEqual([
      { label: 'Cash', value: '₹13,000', sub: '56% of sales', tone: 'default' },
      { label: 'UPI', value: '₹10,400', sub: '44% of sales', tone: 'default' },
      { label: 'Udhaar given', value: '₹0', sub: 'on credit in this period', tone: 'default' },
      { label: 'Split bills', value: '4', sub: 'cash + UPI together', tone: 'default' },
    ]);
  });

  it('wastage for the Owner: cost, top item, top reason, today', () => {
    expect(wastageKpis(R.wastageOwner, '7d', '2026-12-02')).toEqual([
      {
        label: 'Wastage · 7 days',
        value: '₹105.00',
        sub: '0.3% of sales',
        tone: 'danger',
        locked: false,
      },
      {
        label: 'Top item',
        value: 'Tomato',
        sub: '3 kg · mostly Spoiled',
        tone: 'default',
        locked: false,
      },
      {
        label: 'Top reason',
        value: 'Spoiled',
        sub: '86% of wastage',
        tone: 'default',
        locked: false,
      },
      { label: 'Today', value: '₹60', sub: 'at cost', tone: 'default', locked: false },
    ]);
  });

  it('wastage for the Manager: the costs the server left out stay locked (AB-OQ-12)', () => {
    const k = wastageKpis(R.wastageManager, '7d', '2026-12-02');
    expect(k[0]).toEqual({
      label: 'Wastage · 7 days',
      value: '',
      sub: null,
      tone: 'danger',
      locked: true,
    });
    expect(k[1]?.value).toBe('Tomato');
    expect(k[3]).toEqual({
      label: 'Today',
      value: '',
      sub: 'at cost',
      tone: 'default',
      locked: true,
    });
  });
});
