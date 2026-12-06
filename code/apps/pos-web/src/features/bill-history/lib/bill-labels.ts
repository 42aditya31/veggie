import { formatInr, formatQty } from '@vp/domain';
import type { BillDetail, BillEditResponse } from '@vp/pos-contracts';

import { formatTime } from '@/shared/lib/format';

const MODE = { cash: 'Cash', upi: 'UPI', credit: 'Udhaar' } as const;
type Mode = keyof typeof MODE;

/** "7:42 PM", or "16/11 7:42 PM" for another day (05 §C.8.2). */
export function rowTime(createdAt: string, businessDate: string, today: string): string {
  const time = formatTime(createdAt);
  return businessDate === today
    ? time
    : `${businessDate.slice(8, 10)}/${businessDate.slice(5, 7)} ${time}`;
}

/** "Cash + UPI", or "—" when nothing was paid. */
export const modesLabel = (modes: readonly Mode[]): string =>
  modes.length === 0 ? '—' : modes.map((m) => MODE[m]).join(' + ');

/** "Cash ₹500 · UPI refund ₹60" from `payments.net` ([Confirmed] L494). */
export function paymentLine(net: readonly { mode: Mode; amountPaise: number }[]): string {
  return net
    .filter((p) => p.amountPaise !== 0)
    .map((p) =>
      p.amountPaise > 0
        ? `${MODE[p.mode]} ${formatInr(p.amountPaise)}`
        : `${MODE[p.mode]} refund ${formatInr(-p.amountPaise)}`,
    )
    .join(' · ');
}

export interface EditCard {
  title: string;
  change: string;
  what: string;
  money: string;
  tone: 'refund' | 'collect' | 'none';
}

/** An "Edit history" card ([Confirmed] L507–509). */
export function editCard(e: BillDetail['edits'][number]): EditCard {
  const what = [
    e.changes
      .map((c) =>
        c.changeMilli < 0
          ? `Removed ${c.name} ${formatQty(c.unit, -c.changeMilli)}`
          : `Added ${c.name} ${formatQty(c.unit, c.changeMilli)}`,
      )
      .join(' · '),
    e.reason,
    e.approvedByName === null ? null : `approved by ${e.approvedByName}`,
  ]
    .filter((p): p is string => p !== null && p !== '')
    .join(' · ');
  const mode = e.settlementMode === null ? null : MODE[e.settlementMode];
  let money: string;
  let tone: EditCard['tone'];
  if (e.deltaPaise < 0) {
    money = [
      `Refund ${formatInr(-e.deltaPaise)}`,
      mode,
      e.creditNoteNo === null ? null : `credit note ${e.creditNoteNo}`,
    ]
      .filter(Boolean)
      .join(' · ');
    tone = 'refund';
  } else if (e.deltaPaise > 0) {
    money = [`Collected ${formatInr(e.deltaPaise)}`, mode].filter(Boolean).join(' · ');
    tone = 'collect';
  } else {
    money = 'Total unchanged';
    tone = 'none';
  }
  return {
    title: `Rev ${String(e.toRev)} · ${formatTime(e.createdAt)} · ${e.editedBy.shortName} · ${e.terminal.name}`,
    change: `${formatInr(e.fromTotalPaise)} → ${formatInr(e.toTotalPaise)}`,
    what,
    money,
    tone,
  };
}

interface PreviewLike {
  changed: boolean;
  isVoid: boolean;
  deltaPaise: number;
}

/** The delta card of edit mode (05 §C.8.6). */
export function deltaCard(p: PreviewLike & { totalPaise: number }): {
  label: string;
  sub: string;
  tone: 'none' | 'refund' | 'collect';
} {
  if (!p.changed)
    return { label: 'No changes yet', sub: 'Tap − or × to change the bill', tone: 'none' };
  const total = `New total ${formatInr(p.totalPaise)}`;
  if (p.isVoid)
    return {
      label: 'Void bill · refund',
      sub: `${total} · items go back to stock`,
      tone: 'refund',
    };
  if (p.deltaPaise < 0)
    return {
      label: 'Refund to customer',
      sub: `${total} · items go back to stock`,
      tone: 'refund',
    };
  if (p.deltaPaise > 0) return { label: 'Collect from customer', sub: total, tone: 'collect' };
  return { label: 'No money change', sub: total, tone: 'none' };
}

/** "Save changes" / "Save · refund ₹60" / "Save · collect ₹30" / "Void bill · refund ₹248" ([Confirmed] L531). */
export function saveLabel(p: PreviewLike): string {
  if (!p.changed || p.deltaPaise === 0) return 'Save changes';
  if (p.isVoid) return `Void bill · refund ${formatInr(-p.deltaPaise)}`;
  return p.deltaPaise < 0
    ? `Save · refund ${formatInr(-p.deltaPaise)}`
    : `Save · collect ${formatInr(p.deltaPaise)}`;
}

const MODE_WORDS: Partial<Record<Mode, string>> = { cash: 'in cash', upi: 'by UPI' };

/** The toast after a save ([Confirmed] L323–325; the void's credit note: [Decision] fixes B15). */
export function successToast(edit: BillEditResponse['edit']): string {
  const words = edit.settlementMode === null ? undefined : MODE_WORDS[edit.settlementMode];
  const withMode = (s: string) => (words === undefined ? s : `${s} ${words}`);
  const cn = edit.creditNoteNo === null ? '' : ` · ${edit.creditNoteNo}`;
  if (edit.status === 'voided')
    return `${withMode(`Bill voided · refund ${formatInr(-edit.deltaPaise)}`)}${cn}`;
  if (edit.deltaPaise < 0)
    return `${withMode(`Saved · refund ${formatInr(-edit.deltaPaise)}`)}${cn}`;
  if (edit.deltaPaise > 0) return withMode(`Saved · collect ${formatInr(edit.deltaPaise)}`);
  return 'Saved · total unchanged';
}
