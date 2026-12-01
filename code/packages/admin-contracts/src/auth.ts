import { MOBILE_NUMBER_PATTERN, MobileNumber } from '@vp/api-core';
import { normaliseMobile } from '@vp/domain';
import { z } from 'zod';

import { ADMIN_API_PREFIX, defineAdminEndpoint, Permission } from './common';

/** Auth & shell endpoints #1–#3 (04 §C.1, 02 §6.1). */

const MOBILE_MESSAGE = 'Enter a 10-digit mobile number.';
const PIN_MESSAGE = 'Enter your 6-digit PIN.';

/**
 * Sign-in form. Fields are declared in the screen's validation order, so the first issue is the
 * message the screen shows first (04 §B.5). The mobile may be typed with spaces or "+91"; it is
 * reduced to its last 10 digits before the check. PINs are 6 digits (OD-03).
 */
export const LoginRequest = z.object({
  mobile: z
    .string({ error: MOBILE_MESSAGE })
    .transform(normaliseMobile)
    .pipe(z.string().regex(MOBILE_NUMBER_PATTERN, MOBILE_MESSAGE)),
  pin: z.string({ error: PIN_MESSAGE }).regex(/^\d{6}$/, PIN_MESSAGE),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const AdminRole = z.enum(['owner', 'manager']);
export type AdminRole = z.infer<typeof AdminRole>;

export const AdminUser = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  role: AdminRole,
  mobile: MobileNumber,
});
export type AdminUser = z.infer<typeof AdminUser>;

/** Idle timeout 12 h, absolute lifetime 7 days (OD-04); `expiresAt` is the absolute end. */
export const SessionInfo = z.object({
  expiresAt: z.iso.datetime(),
  idleTimeoutSeconds: z.number().int().positive(),
});

/** Body of `POST /auth/login` (200) and `GET /auth/me`. */
export const MeResponse = z.object({
  user: AdminUser,
  permissions: z.array(Permission),
  session: SessionInfo,
});
export type MeResponse = z.infer<typeof MeResponse>;

/** `details` of a `423 LOCKED` error: when the sign-in lock ends. */
export const LockedDetails = z.object({ until: z.iso.datetime() });

export const login = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/auth/login`,
  request: { body: LoginRequest },
  response: { 200: MeResponse },
  errors: ['VALIDATION_FAILED', 'INVALID_CREDENTIALS', 'LOCKED', 'RATE_LIMITED', 'FORBIDDEN'],
  auth: 'public',
});

/**
 * Revokes the current session and clears the cookie. Always `204`, also when the session is
 * already revoked or expired (04 §C.1 #2), so it needs no valid session.
 */
export const logout = defineAdminEndpoint({
  method: 'POST',
  path: `${ADMIN_API_PREFIX}/auth/logout`,
  response: { 204: z.undefined() },
  errors: ['FORBIDDEN'],
  auth: 'public',
});

export const me = defineAdminEndpoint({
  method: 'GET',
  path: `${ADMIN_API_PREFIX}/auth/me`,
  response: { 200: MeResponse },
  errors: ['UNAUTHENTICATED'],
  auth: 'authenticated',
});
