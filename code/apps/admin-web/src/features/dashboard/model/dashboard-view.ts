import type {
  DashboardRange,
  DashboardSummaryResponse,
  MoneyFlowResponse,
} from '@vp/admin-contracts';
import { formatDate, formatInr } from '@vp/domain';
import type { IconName } from '@vp/ui-tokens/icons';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;
const HIDDEN = '₹ ••••';

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);
const weekday = (date: string): string => WEEKDAYS[utc(date).getUTCDay()] ?? '';
const day = (date: string): number => utc(date).getUTCDate();
const month = (date: string): string => MONTHS[utc(date).getUTCMonth()] ?? '';

/** "Good morning/afternoon/evening, {first name}" by the IST hour [Decision]. */
export function greeting(firstName: string, now: Date): string {
  const hour = new Date(now.getTime() + IST_OFFSET_MS).getUTCHours();
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${part}, ${firstName}`;
}

/** The sub-label under the greeting [Confirmed formats]. */
export function rangeLabel(s: Pick<DashboardSummaryResponse, 'range' | 'from' | 'to'>): string {
  const year = s.to.slice(0, 4);
  if (s.range === 'today') return `${weekday(s.to)}, ${formatDate(s.to)} · live`;
  if (s.range === 'this_month') return `1 – ${String(day(s.to))} ${month(s.to)} ${year}`;
  return `${weekday(s.from)} ${String(day(s.from))} – ${weekday(s.to)} ${String(day(s.to))} ${month(s.to)} ${year}`;
}

export interface Delta {
  text: string;
  good: boolean;
}

const arrow = (pct: number) => `${pct < 0 ? '▼' : '▲'} ${String(Math.abs(pct))}%`;

/** "Sales" DeltaPill: up is good; none without a comparison. */
export function salesDelta(s: DashboardSummaryResponse['sales']): Delta | null {
  if (s.compare === null || s.deltaPct === null) return null;
  const vs = s.compare === 'yesterday' ? 'vs yesterday' : 'vs last week';
  return { text: `${arrow(s.deltaPct)} ${vs}`, good: s.deltaPct >= 0 };
}

/** "Expenses paid" DeltaPill: down is good; the window named by its dates. */
export function expensesDelta(e: DashboardSummaryResponse['expensesPaid']): Delta | null {
  if (e.deltaPct === null) return null;
  const span = (utc(e.compareTo).getTime() - utc(e.compareFrom).getTime()) / DAY_MS + 1;
  let vs: string;
  if (span === 1) vs = 'vs yesterday';
  else if (span === 7) vs = 'vs last week';
  else {
    const toMonth = month(e.compareTo) === month(e.compareFrom) ? '' : `${month(e.compareTo)} `;
    vs = `vs ${month(e.compareFrom)} ${String(day(e.compareFrom))}–${toMonth}${String(day(e.compareTo))}`;
  }
  return { text: `${arrow(e.deltaPct)} ${vs}`, good: e.deltaPct <= 0 };
}

export interface KpiCard {
  label: string;
  dot: 'primary' | 'accent' | 'leaf' | 'danger' | 'sky';
  value: string;
  tone: 'default' | 'danger';
  delta: Delta | null;
  sub: string;
}

/** The four KPI cards (03 C.5); ‡ "Est. gross profit" is "₹ ••••" / "owner only" for the Manager. */
export function kpiCards(s: DashboardSummaryResponse): KpiCard[] {
  const negative = s.netCashPaise < 0;
  const gp = s.estGrossProfit;
  return [
    {
      label: 'Sales',
      dot: 'primary',
      value: formatInr(s.sales.valuePaise),
      tone: 'default',
      delta: salesDelta(s.sales),
      sub: `${String(s.sales.bills)} bills & orders`,
    },
    {
      label: 'Expenses paid',
      dot: 'accent',
      value: formatInr(s.expensesPaid.valuePaise),
      tone: 'default',
      delta: expensesDelta(s.expensesPaid),
      sub: `${String(s.expensesPaid.payments)} payments`,
    },
    {
      label: 'Net cash',
      dot: negative ? 'danger' : 'leaf',
      value: negative ? `− ${formatInr(-s.netCashPaise)}` : formatInr(s.netCashPaise),
      tone: negative ? 'danger' : 'default',
      delta: null,
      sub: 'sales minus expenses paid',
    },
    {
      label: 'Est. gross profit',
      dot: 'sky',
      value: gp === undefined ? HIDDEN : formatInr(gp.valuePaise),
      tone: 'default',
      delta: null,
      sub: gp === undefined ? 'owner only' : `~${String(gp.gpPct)}% of sales, from your margins`,
    },
  ];
}

export interface StripTile {
  label: string;
  value: string;
  tone: 'default' | 'amber' | 'danger' | 'success';
  href: string;
}

const money = (v: number | undefined) => (v === undefined ? HIDDEN : formatInr(v));
const dangerIfAny = (v: number | undefined) =>
  v === undefined ? 'default' : v > 0 ? 'danger' : 'default';

/** The 8 strip tiles [Confirmed labels and targets]; ‡ values "₹ ••••" for the Manager. */
export function stripTiles(s: DashboardSummaryResponse['strip']): StripTile[] {
  return [
    {
      label: 'Average bill',
      value: s.averageBillPaise === null ? '—' : formatInr(s.averageBillPaise),
      tone: 'default',
      href: '/invoices',
    },
    {
      label: 'Udhaar outstanding',
      value: formatInr(s.udhaarOutstandingPaise),
      tone: s.udhaarOutstandingPaise > 0 ? 'amber' : 'default',
      href: '/customers?filter=udhaar',
    },
    {
      label: 'Bills to pay',
      value: formatInr(s.billsToPayPaise),
      tone: s.billsToPayPaise > 0 ? 'danger' : 'success',
      href: '/expenses',
    },
    {
      label: 'Salary still to pay',
      value: money(s.salaryStillToPayPaise),
      tone: dangerIfAny(s.salaryStillToPayPaise),
      href: '/employees',
    },
    {
      label: 'Staff advances',
      value: formatInr(s.staffAdvancesPaise),
      tone: 'amber',
      href: '/expenses?tab=advances',
    },
    {
      label: 'Stock value at cost',
      value: money(s.stockValueAtCostPaise),
      tone: 'default',
      href: '/stock',
    },
    {
      label: 'Wastage today',
      value: money(s.wastageTodayPaise),
      tone: dangerIfAny(s.wastageTodayPaise),
      href: '/stock?tab=wastage',
    },
    {
      label: 'Customers with udhaar',
      value: String(s.customersWithUdhaar),
      tone: 'default',
      href: '/customers?filter=udhaar',
    },
  ];
}

export interface QuickAction {
  title: string;
  sub: string;
  icon: IconName;
  tone: 'leaf' | 'amber' | 'info' | 'neutral';
  href: string;
}

/** The four quick actions [Confirmed copy]. */
export function quickActions(q: DashboardSummaryResponse['quickActions']): QuickAction[] {
  return [
    {
      title: "Enter today's costs",
      sub: `${String(q.costsUpdatedToday)} of ${String(q.productsTotal)} updated today`,
      icon: 'tag',
      tone: 'leaf',
      href: '/prices',
    },
    {
      title: 'Add an expense',
      sub: 'With a photo of the bill',
      icon: 'camera',
      tone: 'amber',
      href: '/expenses?expense=new',
    },
    {
      title: 'Close the day',
      sub: 'Count cash and approve',
      icon: 'cash',
      tone: 'info',
      href: '/payments',
    },
    {
      title: 'Stock & wastage',
      sub: `${String(q.lowStockCount)} items running low`,
      icon: 'crate',
      tone: 'neutral',
      href: '/stock',
    },
  ];
}

export interface FlowColumn {
  key: string;
  label: string;
  inRange: boolean;
  salesPaise: number;
  expensesPaise: number;
  tip: string;
}

/** Money in vs money out columns: "Today", "Wed 11", or the day number for a month window. */
export function flowColumns(
  days: MoneyFlowResponse['days'],
  today: string,
  range: DashboardRange,
): FlowColumn[] {
  return days.map((d) => {
    const isToday = d.date === today;
    const label = isToday
      ? 'Today'
      : range === 'this_month'
        ? String(day(d.date))
        : `${weekday(d.date)} ${String(day(d.date))}`;
    const name = isToday ? 'Today' : `${String(day(d.date))} ${month(d.date)}`;
    return {
      key: d.date,
      label,
      inRange: d.inRange,
      salesPaise: d.salesPaise,
      expensesPaise: d.expensesPaidPaise,
      tip: `${name}: sales ${formatInr(d.salesPaise)} · expenses ${formatInr(d.expensesPaidPaise)}`,
    };
  });
}

/** "7 AM" … "12 PM" … "8 PM". */
export function hourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12)} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** Bar value: "{x.x}k" from ₹1,000, plain rupees below, blank for 0 (03 C.5). */
export function hourValueLabel(paise: number): string {
  if (paise <= 0) return '';
  if (paise < 100_000) return formatInr(paise);
  const tenths = Math.round(paise / 10_000);
  return `${tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1)}k`;
}

/** Payment split legend rows: amount and share of collected (0% when nothing collected). */
export function splitLegend(
  p: DashboardSummaryResponse['paymentSplit'],
): { name: 'Cash' | 'UPI' | 'Udhaar'; paise: number; value: string; pct: string }[] {
  const pct = (v: number) =>
    `${String(p.collectedPaise === 0 ? 0 : Math.round((v / p.collectedPaise) * 100))}%`;
  return [
    { name: 'Cash', paise: p.cashPaise, value: formatInr(p.cashPaise), pct: pct(p.cashPaise) },
    { name: 'UPI', paise: p.upiPaise, value: formatInr(p.upiPaise), pct: pct(p.upiPaise) },
    {
      name: 'Udhaar',
      paise: p.udhaarPaise,
      value: formatInr(p.udhaarPaise),
      pct: pct(p.udhaarPaise),
    },
  ];
}
