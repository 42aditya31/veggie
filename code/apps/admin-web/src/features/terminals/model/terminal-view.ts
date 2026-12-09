import type {
  CashierRow,
  CashiersResponse,
  TerminalRow,
  TerminalsResponse,
  TerminalStatus,
} from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';

import { formatAgo } from '@/shared/lib/format';
import { formatClock } from '@/shared/lib/labels';
import type { StatTone, StatusTone } from '@/shared/ui';

/** Server-derived status (04 §C.13) → chip; the colours follow Admin v3's terminal card. */
export function terminalStatus(status: TerminalStatus): { label: string; tone: StatusTone } {
  switch (status) {
    case 'billing':
      return { label: 'Billing', tone: 'success' };
    case 'idle':
      return { label: 'Idle', tone: 'neutral' };
    case 'offline':
      return { label: 'Offline', tone: 'neutral' };
    case 'locked':
      return { label: 'Locked', tone: 'danger' };
  }
}

/** "{cashierCode} · since {h:mm AM}" [Confirmed]. */
export function signedInSub(s: NonNullable<TerminalRow['signedIn']>): string {
  return `${s.cashierCode} · since ${formatClock(s.since)}`;
}

/** "Last bill" tile: relative time of the newest bill, "—" when none [Confirmed]. */
export function lastBillLabel(t: TerminalRow, now: Date): string {
  return t.lastBillAt === null ? '—' : formatAgo(t.lastBillAt, now);
}

/** Device label (Admin text) + what the server saw of a paired device [Decision, OD-06]. */
export function deviceLine(t: TerminalRow, now: Date): string {
  if (!t.paired) return `${t.deviceLabel} · No device paired`;
  const seen = t.deviceLastSeenAt === null ? '' : ` · seen ${formatAgo(t.deviceLastSeenAt, now)}`;
  return `${t.deviceLabel} · Device paired${seen}`;
}

/** "Assigned cashier" options: "— No cashier —" + active cashiers [Confirmed]. */
export function assignOptions(
  t: TerminalRow,
  cashiers: readonly CashierRow[],
): { value: string; label: string }[] {
  return [
    { value: '', label: '— No cashier —' },
    ...cashiers
      .filter((c) => c.active)
      .map((c) => {
        const other =
          c.assignedTerminal !== null && c.assignedTerminal.code !== t.code
            ? ` (on ${c.assignedTerminal.name})`
            : '';
        return { value: c.code, label: `${c.shortName} · ${c.code}${other}` };
      }),
  ];
}

/** "Assign to counter" chip in Create cashier [Confirmed]. */
export function counterChipLabel(t: TerminalRow): string {
  return t.assignedCashier === null
    ? t.name
    : `${t.name} · replaces ${t.assignedCashier.shortName}`;
}

export interface Confirm {
  title: string;
  body: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
}

/** 03 C.18.2 "Lock terminal". */
export function lockConfirm(t: TerminalRow): Confirm {
  return {
    title: `Lock ${t.name}?`,
    body:
      t.signedIn === null
        ? 'Nobody can sign in on this counter until you unlock it.'
        : `${t.signedIn.shortName} is signed out now and nobody can sign in on this counter until you unlock it.`,
    confirmLabel: 'Lock',
    tone: 'danger',
  };
}

/** 03 C.18.2 "Sign out terminal". */
export function signOutConfirm(t: TerminalRow, shortName: string): Confirm {
  return {
    title: `Sign ${shortName} out of ${t.name}?`,
    body: `The POS on ${t.name} goes back to the sign-in screen.`,
    confirmLabel: 'Sign out',
    tone: 'danger',
  };
}

/** 03 C.18.2 "Unpair device". */
export function unpairConfirm(t: TerminalRow): Confirm {
  return {
    title: `Unpair the device on ${t.name}?`,
    body: 'The counter is signed out and must be paired again with a new code before anyone can bill on it.',
    confirmLabel: 'Unpair',
    tone: 'danger',
  };
}

/** 03 C.18.2 "Disable cashier". */
export function disableConfirm(c: CashierRow): Confirm {
  return {
    title: `Disable ${c.shortName}?`,
    body: `${c.shortName} is signed out of every counter and can't sign in until enabled again.`,
    confirmLabel: 'Disable',
    tone: 'danger',
  };
}

/** 03 C.18.2 "Reset cashier PIN". */
export function resetPinConfirm(c: CashierRow): Confirm {
  return {
    title: `Reset ${c.shortName}'s PIN?`,
    body: `The old PIN stops working. ${c.shortName} stays signed in on the counter and needs the new PIN next time.`,
    confirmLabel: 'Reset PIN',
    tone: 'primary',
  };
}

/**
 * Assigning is confirmed only when it ends a live session: someone else signed in here, or the
 * chosen cashier signed in on another counter (03 C.15, C.18.2). `next` null = "— No cashier —".
 */
export function assignConfirm(
  t: TerminalRow,
  next: string | null,
  cashiers: readonly CashierRow[],
): Confirm | null {
  if (next === null) {
    if (t.signedIn === null) return null;
    return {
      title: `Clear ${t.name}?`,
      body: `${t.signedIn.shortName} is signed out of ${t.name}.`,
      confirmLabel: 'Clear',
      tone: 'danger',
    };
  }
  const chosen = cashiers.find((c) => c.code === next);
  const parts: string[] = [];
  if (t.signedIn !== null && t.signedIn.cashierCode !== next) {
    parts.push(`${t.signedIn.shortName} is signed out of ${t.name}.`);
  }
  const elsewhere = chosen?.counterNow ?? null;
  if (chosen !== undefined && elsewhere !== null && elsewhere.terminalCode !== t.code) {
    parts.push(`${chosen.shortName} is signed out of ${elsewhere.terminalName}.`);
  }
  if (parts.length === 0) return null;
  return {
    title: `Assign ${chosen?.shortName ?? next} to ${t.name}?`,
    body: parts.join(' '),
    confirmLabel: 'Assign',
    tone: 'primary',
  };
}

/** The four KPI cards [Confirmed labels]. */
export function kpiCards(
  terminals: TerminalsResponse['summary'],
  cashiers: CashiersResponse['summary'],
): { label: string; value: string; sub: string; tone: StatTone }[] {
  return [
    {
      label: 'Terminals online',
      value: `${String(terminals.onlineUnlocked)} of ${String(terminals.terminalsTotal)}`,
      sub: `${String(terminals.billingNow)} billing now`,
      tone: 'default',
    },
    {
      label: 'Cashier accounts',
      value: String(cashiers.active),
      sub: `${String(cashiers.onDuty)} on duty · ${String(cashiers.disabled)} disabled`,
      tone: 'default',
    },
    {
      label: 'Counter sales today',
      value: formatInr(terminals.counterSalesTodayPaise),
      sub: `${String(terminals.billsToday)} bills across all counters`,
      tone: 'default',
    },
    {
      label: 'Bill edits today',
      value: String(terminals.billEditsToday),
      sub: `${formatInr(terminals.refundedTodayPaise)} refunded to customers`,
      tone: terminals.billEditsToday > 0 ? 'amber' : 'default',
    },
  ];
}
