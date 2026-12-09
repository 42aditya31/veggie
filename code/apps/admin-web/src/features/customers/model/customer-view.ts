import type {
  CustomerBillsResponse,
  CustomerDetailResponse,
  CustomerTag,
  SettlementMode,
} from '@vp/admin-contracts';
import { formatInr, formatMobile } from '@vp/domain';

import { formatAgo } from '@/shared/lib/format';
import type { StatusTone } from '@/shared/ui';

const TAGS: Partial<Record<CustomerTag, { label: string; tone: StatusTone }>> = {
  counter: { label: 'Counter', tone: 'success' },
  udhaar: { label: 'Udhaar', tone: 'amber' },
  weekly: { label: 'Weekly', tone: 'info' },
};

/** "Type" chips: every tag except "online" (online orders are not in v1) (03 C.9). */
export function customerTags(tags: readonly CustomerTag[]): { label: string; tone: StatusTone }[] {
  return tags.flatMap((t) => {
    const tag = TAGS[t];
    return tag === undefined ? [] : [tag];
  });
}

/** Drawer header: "{mobile} · {pincode}", the pincode left out when blank. */
export function headerSub(mobile: string, pincode: string): string {
  return pincode === '' ? formatMobile(mobile) : `${formatMobile(mobile)} · ${pincode}`;
}

/** The four stat tiles [Confirmed labels]. */
export function statTiles(s: CustomerDetailResponse['stats']): { label: string; value: string }[] {
  return [
    { label: 'Lifetime', value: formatInr(s.lifetimeSpendPaise) },
    { label: 'Udhaar due', value: formatInr(s.udhaarDuePaise) },
    { label: 'Counter visits', value: String(s.visits) },
    { label: 'Average bill', value: formatInr(s.averageBillPaise) },
  ];
}

/** "Limit ₹X" with the due ÷ limit bar; "No limit set" and no bar without a limit [Decision]. */
export function limitLine(
  limitPaise: number | null,
  duePaise: number,
): { text: string; percent: number | null } {
  if (limitPaise === null || limitPaise <= 0) return { text: 'No limit set', percent: null };
  return {
    text: `Limit ${formatInr(limitPaise)}`,
    percent: Math.min(100, Math.round((duePaise / limitPaise) * 100)),
  };
}

/** A ledger amount: above 0 adds to the due (amber), below 0 takes off (green) (03 C.9). */
export function ledgerAmount(paise: number): { text: string; tone: 'amber' | 'success' } {
  return paise < 0
    ? { text: `−${formatInr(-paise)}`, tone: 'success' }
    : { text: `+${formatInr(paise)}`, tone: 'amber' };
}

const MODE_LABEL: Record<SettlementMode, string> = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' };

/** A "Bill history" row: "Counter bill {billNo}", "{relative} · {modes}" (03 C.9). */
export function billLine(
  b: CustomerBillsResponse['items'][number],
  now: Date,
): { title: string; sub: string; amount: string } {
  const modes = b.modes.map((m) => MODE_LABEL[m]).join(' + ');
  return {
    title: `Counter bill ${b.billNo}`,
    sub: modes === '' ? formatAgo(b.createdAt, now) : `${formatAgo(b.createdAt, now)} · ${modes}`,
    amount: formatInr(b.totalPaise),
  };
}

/** Quick amounts ₹500, ₹1,000, ₹1,500; "Full" is the due [Confirmed]. */
export const QUICK_AMOUNTS = [50_000, 100_000, 150_000] as const;

/** An amount above the due is capped to it by the server [Confirmed]; the page shows it first (E6). */
export function receivedPaise(amountPaise: number, duePaise: number): number {
  return Math.min(amountPaise, duePaise);
}

export function confirmLabel(amountPaise: number | null, duePaise: number): string {
  return amountPaise === null
    ? 'Confirm payment'
    : `Confirm payment · ${formatInr(receivedPaise(amountPaise, duePaise))}`;
}
