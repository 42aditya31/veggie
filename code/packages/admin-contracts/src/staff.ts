import { MobileNumber } from '@vp/api-core';
import { z } from 'zod';

import { AdminRole, MobileNumberInput } from './auth';
import { ADMIN_API_PREFIX, defineAdminEndpoint, freeText, Permission } from './common';

/**
 * Staff & roles endpoints #83–#86 (04 §C.14), all Owner-only. OD-05: a minimal Manager-login
 * admin (create, reset PIN, deactivate). The owner's own login is managed with the server CLI.
 */

/** The enforced role → permission map, so the matrix the owner sees is the real one (#83). */
export const PermissionMatrixResponse = z.object({
  roles: z.array(AdminRole),
  permissions: z.array(z.object({ key: Permission, owner: z.boolean(), manager: z.boolean() })),
});
export type PermissionMatrixResponse = z.infer<typeof PermissionMatrixResponse>;

/** A back-office login; `employeeCode` when it is linked to the staff list. */
export const AdminUserRow = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  role: AdminRole,
  mobile: MobileNumber,
  active: z.boolean(),
  employeeCode: z.string().nullable(),
});
export type AdminUserRow = z.infer<typeof AdminUserRow>;

/** A 6-digit back-office PIN (OD-03), returned once and never again. */
const NewAdminPin = z.string().regex(/^\d{6}$/);

/** "Add manager login" (#84): fields in the modal's validation order (04 §B.5). */
export const CreateManagerRequest = z.object({
  name: freeText(1, 80, 'Enter the full name.'),
  mobile: MobileNumberInput,
  employeeCode: z.string().trim().min(1).optional(),
});
export type CreateManagerRequest = z.infer<typeof CreateManagerRequest>;

export const CreateManagerResponse = z.object({ user: AdminUserRow, pin: NewAdminPin });
export type CreateManagerResponse = z.infer<typeof CreateManagerResponse>;

export const AdminUserIdParams = z.object({ id: z.coerce.number().int().positive() });

export const ResetManagerPinResponse = z.object({
  id: z.number().int().positive(),
  pin: NewAdminPin,
});
export type ResetManagerPinResponse = z.infer<typeof ResetManagerPinResponse>;

export const DeactivateManagerResponse = z.object({
  id: z.number().int().positive(),
  active: z.literal(false),
});
export type DeactivateManagerResponse = z.infer<typeof DeactivateManagerResponse>;

/** #82: the staff cards. Counter staff are the active cashiers. */
export const StaffOverviewResponse = z.object({
  backOffice: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      role: AdminRole,
      mobile: MobileNumber,
      active: z.boolean(),
      employeeCode: z.string().nullable(),
      /** The latest use of a session not signed out; null when never. */
      lastSeenAt: z.iso.datetime().nullable(),
    }),
  ),
  counter: z.array(
    z.object({
      cashierCode: z.string(),
      name: z.string(),
      role: z.enum(['cashier', 'manager']),
      active: z.boolean(),
      /** "Billing now · {Counter}" while signed in on a counter. */
      billing: z
        .object({ terminalCode: z.string(), terminalName: z.string(), since: z.iso.datetime() })
        .nullable(),
    }),
  ),
});
export type StaffOverviewResponse = z.infer<typeof StaffOverviewResponse>;

export const getStaffOverview = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/staff/overview`,
  response: { 200: StaffOverviewResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'staff:manage',
});

export const getPermissionMatrix = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/permissions/matrix`,
  response: { 200: PermissionMatrixResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN'],
  auth: 'staff:manage',
});

export const createManagerLogin = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/admin-users`,
  request: { body: CreateManagerRequest },
  response: { 201: CreateManagerResponse },
  errors: [
    'VALIDATION_FAILED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'DUPLICATE_ADMIN_MOBILE',
    'EMPLOYEE_INACTIVE',
    'EMPLOYEE_ALREADY_HAS_LOGIN',
    'RATE_LIMITED',
  ],
  auth: 'staff:manage',
});

export const resetManagerPin = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/admin-users/{id}/pin-reset`,
  request: { params: AdminUserIdParams },
  response: { 200: ResetManagerPinResponse },
  errors: ['VALIDATION_FAILED', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'RATE_LIMITED'],
  auth: 'staff:manage',
});

export const deactivateManager = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/admin-users/{id}/deactivate`,
  request: { params: AdminUserIdParams },
  response: { 200: DeactivateManagerResponse },
  errors: ['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CANNOT_DEACTIVATE_OWNER'],
  auth: 'staff:manage',
});
