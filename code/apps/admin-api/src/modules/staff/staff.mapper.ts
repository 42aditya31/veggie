import { AdminRole, type AdminUserRow } from '@vp/admin-contracts';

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
