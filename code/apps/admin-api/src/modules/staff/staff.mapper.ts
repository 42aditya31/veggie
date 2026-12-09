import { AdminRole, type AdminUserRow, type StaffOverviewResponse } from '@vp/admin-contracts';

import type { StaffRepository } from './staff.repository';

type CounterRecord = Awaited<ReturnType<StaffRepository['counter']>>[number];

/** A back-office login as Staff & roles shows it (04 #84). */
export function toAdminUserRow(
  user: { id: number; name: string; mobile: string; role: string; active: boolean },
  employeeCode: string | null,
): AdminUserRow {
  return {
    id: user.id,
    name: user.name,
    role: AdminRole.parse(user.role),
    mobile: user.mobile,
    active: user.active,
    employeeCode,
  };
}

/** A counter card (04 #82): "Billing now · {Counter}" while signed in. */
export function toCounterCard(row: CounterRecord): StaffOverviewResponse['counter'][number] {
  const { terminal_code: code, terminal_name: name, session_started_at: since } = row;
  return {
    cashierCode: row.code,
    name: row.name,
    role: row.role === 'manager' ? 'manager' : 'cashier',
    active: row.active,
    billing:
      code === null || name === null || since === null
        ? null
        : { terminalCode: code, terminalName: name, since: since.toISOString() },
  };
}
