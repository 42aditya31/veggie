import { type AdminRole, type Permission, PERMISSIONS } from '@vp/admin-contracts';

/**
 * Which role holds which permission (02 §7.1, 04 §C.0.2). The only place this is decided:
 * `GET /auth/me` and the permission matrix are generated from it.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AdminRole, ReadonlySet<Permission>>> = {
  owner: new Set(PERMISSIONS),
  manager: new Set<Permission>([
    'dashboard:view',
    'prices:enter_daily_cost',
    'prices:toggle_availability',
    'products:edit_details',
    'stock:adjust',
    'customers:view',
    'customers:receive_payment',
    'invoices:view',
    'invoices:reprint',
    'day_close:approve',
    'reports:view',
    'employees:view',
    'advances:pay',
    'expenses:view',
    'expenses:write',
    'expenses:export',
    'pos_admin:manage',
  ]),
};

/** The role's keys in catalogue order, so responses are stable. */
export const permissionList = (role: AdminRole): Permission[] =>
  PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));

/** Whether the signed-in user holds a key: services use it for rules that depend on the input. */
export const can = (actor: { permissions: ReadonlySet<Permission> }, key: Permission): boolean =>
  actor.permissions.has(key);
