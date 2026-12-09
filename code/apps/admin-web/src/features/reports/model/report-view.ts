import type { DailySalesReport, PaymentModesReport, WastageReport } from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';

import { formatQty } from '@/shared/lib/format';
import { wastageReasonLabel } from '@/shared/lib/labels';
import type { StatTone } from '@/shared/ui';

/** Range chips "Today" / "Last 7 days" (default) / "This month" (03 C.12, OD-37). */
export type Range = 'today' | '7d' | 'month';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);
const iso = (d: Date): string => d.toISOString().slice(0, 10);

/** Business dates for a range, both ends included; `to` is always today. */
export function rangeDates(range: Range, today: string): { from: string; to: string } {
  if (range === 'today') return { from: today, to: today };
  if (range === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: iso(new Date(utc(today).getTime() - 6 * DAY_MS)), to: today };
}

const RANGE_WORDS: Record<Range, string> = { today: 'today', '7d': '7 days', month: 'this month' };
const VERSUS: Record<Range, string> = {
  today: 'vs yesterday',
  '7d': 'vs previous week',
  month: 'vs previous period',
};

/** "Wed 11" style, "Today" for today, the day number alone for "This month". */
export function dayLabel(date: string, today: string, range: Range): string {
  if (date === today) return 'Today';
  const d = utc(date);
  const day = String(d.getUTCDate());
  return range === 'month' ? day : `${WEEKDAYS[d.getUTCDay()] ?? ''} ${day}`;
}

/** A bar's value label in thousands of rupees: "12.4k", "11k", "0". */
export function barLabel(paise: number): string {
  const tenths = Math.round(paise / 10_000);
  if (tenths === 0) return '0';
  return `${tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1)}k`;
}

/** "▲/▼ {x}% vs previous week" (by range); null when there is nothing to compare. */
export function deltaSub(deltaPct: number | null, range: Range): string | null {
  if (deltaPct === null) return null;
  return `${deltaPct < 0 ? '▼' : '▲'} ${String(Math.abs(deltaPct))}% ${VERSUS[range]}`;
}

interface Kpi {
  label: string;
  value: string;
  sub: string | null;
  tone: StatTone;
}

export function dailyKpis(r: DailySalesReport, range: Range, today: string): Kpi[] {
  return [
    {
      label: `Sales · ${RANGE_WORDS[range]}`,
      value: formatInr(r.totals.salesPaise),
      sub: deltaSub(r.previousPeriod.deltaPct, range),
      tone: 'default',
    },
    { label: 'Bills', value: String(r.totals.bills), sub: 'counter bills', tone: 'default' },
    {
      label: 'Average bill',
      value: r.totals.averageBillPaise === null ? '—' : formatInr(r.totals.averageBillPaise),
      sub: 'per bill',
      tone: 'default',
    },
    {
      label: 'Best day',
      value: r.bestDay === null ? '—' : dayLabel(r.bestDay.date, today, '7d'),
      sub: r.bestDay === null ? null : formatInr(r.bestDay.salesPaise),
      tone: 'default',
    },
  ];
}

const share = (pct: number | null) => (pct === null ? null : `${String(pct)}% of sales`);

export function paymentKpis(r: PaymentModesReport): Kpi[] {
  return [
    {
      label: 'Cash',
      value: formatInr(r.totals.cashPaise),
      sub: share(r.totals.cashSharePct),
      tone: 'default',
    },
    {
      label: 'UPI',
      value: formatInr(r.totals.upiPaise),
      sub: share(r.totals.upiSharePct),
      tone: 'default',
    },
    {
      label: 'Udhaar given',
      value: formatInr(r.totals.udhaarGivenPaise),
      sub: 'on credit in this period',
      tone: 'default',
    },
    {
      label: 'Split bills',
      value: String(r.totals.splitBills),
      sub: 'cash + UPI together',
      tone: 'default',
    },
  ];
}

/**
 * Wastage KPIs. Costs are ‡: the server leaves them out for the Manager (AB-OQ-12), and the page
 * shows a lock for each one it did not receive — it never works a cost out from other figures.
 */
export function wastageKpis(
  r: WastageReport,
  range: Range,
  today: string,
): (Kpi & { locked: boolean })[] {
  const total = r.totals.costPaise;
  const pct = r.totals.pctOfSales;
  const todayDay = r.days.find((d) => d.date === today);
  return [
    {
      label: `Wastage · ${RANGE_WORDS[range]}`,
      value: total === undefined ? '' : formatInr(total, { decimals: 2 }),
      sub: pct === undefined || pct === null ? null : `${pct.toFixed(1)}% of sales`,
      tone: 'danger',
      locked: total === undefined,
    },
    {
      label: 'Top item',
      value: r.topItem?.name ?? '—',
      sub:
        r.topItem === null
          ? null
          : `${formatQty(r.topItem.qtyMilli, r.topItem.unit)} · mostly ${wastageReasonLabel(r.topItem.mainReason)}`,
      tone: 'default',
      locked: false,
    },
    {
      label: 'Top reason',
      value: r.topReason === null ? '—' : wastageReasonLabel(r.topReason.reason),
      sub: r.topReason === null ? null : `${String(r.topReason.sharePct)}% of wastage`,
      tone: 'default',
      locked: false,
    },
    {
      label: 'Today',
      value:
        todayDay === undefined
          ? '—'
          : todayDay.costPaise === undefined
            ? ''
            : formatInr(todayDay.costPaise),
      sub: 'at cost',
      tone: 'default',
      locked: todayDay !== undefined && todayDay.costPaise === undefined,
    },
  ];
}
