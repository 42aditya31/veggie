import {
  type CashierRow,
  CashierRole,
  PrinterWidthMm,
  type TerminalRow,
  type TerminalStatus,
} from '@vp/admin-contracts';

import { versionOf } from '@/shared/version';

import type { PosAdminRepository } from './pos-admin.repository';

type TerminalRecord = Awaited<ReturnType<PosAdminRepository['terminalRows']>>[number];
type CashierRecord = Awaited<ReturnType<PosAdminRepository['cashierRows']>>[number];

const iso = (at: Date | null): string | null => (at === null ? null : at.toISOString());

/**
 * 04 §C.13 "Terminal status", first match: locked, then offline (no heartbeat in 60 s), then
 * billing (an open session), else idle.
 */
export function terminalStatus(t: {
  locked: boolean;
  isOnline: boolean;
  signedIn: boolean;
}): TerminalStatus {
  if (t.locked) return 'locked';
  if (!t.isOnline) return 'offline';
  return t.signedIn ? 'billing' : 'idle';
}

export function toTerminalRow(r: TerminalRecord): TerminalRow {
  const isOnline = r.is_online === true;
  const signedIn =
    r.signed_in_code !== null &&
    r.signed_in_short_name !== null &&
    r.signed_in_name !== null &&
    r.session_started_at !== null
      ? {
          cashierCode: r.signed_in_code,
          shortName: r.signed_in_short_name,
          name: r.signed_in_name,
          since: r.session_started_at.toISOString(),
        }
      : null;
  const assignedCashier =
    r.assigned_code !== null && r.assigned_short_name !== null && r.assigned_name !== null
      ? { code: r.assigned_code, shortName: r.assigned_short_name, name: r.assigned_name }
      : null;
  return {
    code: r.code,
    name: r.name,
    location: r.location,
    deviceLabel: r.device_label,
    printerWidthMm: PrinterWidthMm.parse(r.printer_width_mm),
    locked: r.locked,
    status: terminalStatus({ locked: r.locked, isOnline, signedIn: signedIn !== null }),
    isOnline,
    paired: r.device_last_seen_at !== null,
    deviceLastSeenAt: iso(r.device_last_seen_at),
    assignedCashier,
    signedIn,
    billsToday: r.bills_today,
    salesTodayPaise: r.sales_today_paise,
    lastBillAt: iso(r.last_bill_at),
    hasActivePairingCode: r.has_active_pairing_code,
    version: versionOf(r.updated_at),
  };
}

export function toCashierRow(r: CashierRecord): CashierRow {
  return {
    code: r.code,
    name: r.name,
    shortName: r.short_name,
    role: CashierRole.parse(r.role),
    active: r.active,
    employee: r.employee_code === null ? null : { code: r.employee_code },
    counterNow:
      r.now_terminal_code === null || r.now_terminal_name === null
        ? null
        : { terminalCode: r.now_terminal_code, terminalName: r.now_terminal_name },
    assignedTerminal:
      r.assigned_terminal_code === null || r.assigned_terminal_name === null
        ? null
        : { code: r.assigned_terminal_code, name: r.assigned_terminal_name },
    today: {
      bills: r.bills_today,
      salesPaise: r.sales_today_paise,
      // [Decision] (04 #77 is silent): whole paise, half up; "—" on the page when null.
      averageBillPaise:
        r.bills_today === 0 ? null : Math.round(r.sales_today_paise / r.bills_today),
      edits: r.edits_today,
      refundedPaise: r.refunded_today_paise,
    },
  };
}
