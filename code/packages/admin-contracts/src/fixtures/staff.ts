import type { ErrorEnvelope } from '@vp/api-core';

import { type Permission, PERMISSIONS } from '../common';
import type {
  CreateManagerRequest,
  CreateManagerResponse,
  DeactivateManagerResponse,
  PermissionMatrixResponse,
  ResetManagerPinResponse,
  StaffOverviewResponse,
} from '../staff';

/** Example data for the Staff & roles endpoints (13 §9), with the design's Manager. */

const REQUEST_ID = '0b9f6c1e-6a52-4b2a-9a7e-1f3d2c5b8a10';

/** The keys a Manager holds, as the server enforces them (02 §7.1). */
const MANAGER_KEYS = new Set<Permission>([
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
]);

const error = (code: string, message: string) =>
  ({ error: { code, message, requestId: REQUEST_ID } }) satisfies ErrorEnvelope;

export const staffFixtures = {
  overview: {
    backOffice: [
      {
        id: 1,
        name: 'Anil Shah',
        role: 'owner',
        mobile: '9820012345',
        active: true,
        employeeCode: null,
        lastSeenAt: '2026-12-02T06:00:00.000Z',
      },
      {
        id: 2,
        name: 'Sunita Rao',
        role: 'manager',
        mobile: '9820022331',
        active: true,
        employeeCode: 'EMP-004',
        lastSeenAt: null,
      },
    ],
    counter: [
      {
        cashierCode: 'CSH-001',
        name: 'Ramesh Patel',
        role: 'cashier',
        active: true,
        billing: {
          terminalCode: 'POS-01',
          terminalName: 'Counter 1',
          since: '2026-12-02T03:00:00.000Z',
        },
      },
      {
        cashierCode: 'CSH-002',
        name: 'Pooja Sharma',
        role: 'cashier',
        active: true,
        billing: null,
      },
    ],
  } satisfies StaffOverviewResponse,
  permissionMatrix: {
    roles: ['owner', 'manager'],
    permissions: PERMISSIONS.map((key) => ({ key, owner: true, manager: MANAGER_KEYS.has(key) })),
  } satisfies PermissionMatrixResponse,
  createManagerRequest: {
    name: 'Sunita Rao',
    mobile: '9820022331',
    employeeCode: 'EMP-004',
  } satisfies CreateManagerRequest,
  createManagerResponse: {
    user: {
      id: 2,
      name: 'Sunita Rao',
      role: 'manager',
      mobile: '9820022331',
      active: true,
      employeeCode: 'EMP-004',
    },
    pin: '654321',
  } satisfies CreateManagerResponse,
  resetManagerPinResponse: { id: 2, pin: '304917' } satisfies ResetManagerPinResponse,
  deactivateManagerResponse: { id: 2, active: false } satisfies DeactivateManagerResponse,
  duplicateAdminMobile: error(
    'DUPLICATE_ADMIN_MOBILE',
    'This mobile number already has a back-office login.',
  ),
  employeeInactive: error('EMPLOYEE_INACTIVE', 'This employee is inactive.'),
  employeeAlreadyHasLogin: error(
    'EMPLOYEE_ALREADY_HAS_LOGIN',
    'This employee already has a back-office login.',
  ),
  ownerPinResetRefused: error(
    'VALIDATION_FAILED',
    'Use the server command to reset the owner PIN.',
  ),
  cannotDeactivateOwner: error(
    'CANNOT_DEACTIVATE_OWNER',
    'The owner account can’t be deactivated.',
  ),
};
