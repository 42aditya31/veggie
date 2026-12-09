import type { StaffOverviewResponse } from '@vp/admin-contracts';
import { formatMobile } from '@vp/domain';

import { formatAgo } from '@/shared/lib/format';

const ONLINE_MS = 5 * 60_000;

export interface StaffCard {
  key: string;
  name: string;
  roleLine: string;
  /** Back-office logins only; counter staff have no mobile in #82. */
  mobile: string | null;
  presence: { text: string; online: boolean };
  /** An active Manager's id: the card offers "Reset PIN" and "Deactivate login". */
  managerId: number | null;
}

/** The staff cards (#82, 03 C.16): back-office logins first, then the active counter staff. */
export function staffCards(o: StaffOverviewResponse, now: Date): StaffCard[] {
  const office = o.backOffice.map((u): StaffCard => {
    const owner = u.role === 'owner';
    let presence: StaffCard['presence'];
    if (!u.active) presence = { text: 'Login deactivated', online: false };
    else if (u.lastSeenAt === null) presence = { text: 'Never signed in', online: false };
    else if (now.getTime() - new Date(u.lastSeenAt).getTime() <= ONLINE_MS) {
      presence = { text: 'Online now', online: true };
    } else presence = { text: formatAgo(u.lastSeenAt, now), online: false };
    return {
      key: `office-${String(u.id)}`,
      name: u.name,
      roleLine: owner
        ? 'Owner'
        : u.employeeCode === null
          ? 'Manager'
          : `Manager · ${u.employeeCode}`,
      mobile: formatMobile(u.mobile),
      presence,
      managerId: !owner && u.active ? u.id : null,
    };
  });
  const counter = o.counter.map((c): StaffCard => ({
    key: `counter-${c.cashierCode}`,
    name: c.name,
    roleLine: `${c.role === 'manager' ? 'Manager' : 'Cashier'}${c.billing === null ? '' : ` · ${c.billing.terminalName}`}`,
    mobile: null,
    presence:
      c.billing === null
        ? { text: 'Not billing', online: false }
        : { text: 'Billing now', online: true },
    managerId: null,
  }));
  return [...office, ...counter];
}

export interface Confirm {
  title: string;
  body: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
}

/** 03 C.18.2 "Reset Manager PIN". */
export function resetPinConfirm(name: string): Confirm {
  return {
    title: `Reset ${name}'s PIN?`,
    body: `${name} is signed out of the back office everywhere and must sign in with the new PIN.`,
    confirmLabel: 'Reset PIN',
    tone: 'primary',
  };
}

/** 03 C.18.2 "Deactivate Manager login". */
export function deactivateConfirm(name: string): Confirm {
  return {
    title: `Deactivate ${name}'s login?`,
    body: `${name} is signed out and can't sign in to the back office. This can't be undone in this version.`,
    confirmLabel: 'Deactivate',
    tone: 'danger',
  };
}
