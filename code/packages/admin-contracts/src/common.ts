import type { EndpointContract } from '@vp/api-core';
import { z } from 'zod';

/** Prefix of every Admin API path (04 §A, 13 §3). */
export const ADMIN_API_PREFIX = '/api/admin/v1';

/**
 * Permission keys the Admin Backend enforces (02 §7.1). `GET /auth/me` returns the signed-in
 * user's keys; the frontend only uses them to hide controls (03 §B). Which role holds which key
 * is decided by the server.
 */
export const PERMISSIONS = [
  'dashboard:view',
  'finance:view_cost_profit',
  'prices:enter_daily_cost',
  'prices:toggle_availability',
  'products:edit_details',
  'products:edit_pricing',
  'stock:adjust',
  'customers:view',
  'customers:receive_payment',
  'invoices:view',
  'invoices:reprint',
  'day_close:approve',
  'day_close:reopen',
  'reports:view',
  'employees:view',
  'employees:manage',
  'payroll:pay',
  'advances:pay',
  'advances:change_emi',
  'expenses:view',
  'expenses:write',
  'expenses:export',
  'expenses:delete',
  'budgets:edit',
  'pos_admin:manage',
  'staff:manage',
  'settings:edit',
] as const;
export const Permission = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof Permission>;

/**
 * Who may call an endpoint (04 §C.0.2): `public` (no session), `authenticated` (any signed-in
 * admin user) or one permission key.
 */
export type AdminAuth = 'public' | 'authenticated' | Permission;

/**
 * `defineEndpoint` for the Admin API: `auth` must be an {@link AdminAuth}. `ifMatch: true` marks
 * an endpoint that needs `If-Match: "<version>"` (04 §C.0.1), so the client can require it.
 */
export const defineAdminEndpoint = <
  const T extends EndpointContract & { readonly auth: AdminAuth; readonly ifMatch?: true },
>(
  contract: T,
): T => contract;

/** U+0000–U+001F (04 §B.5). UTF-16 surrogates are never below 0x20, so emoji pass. */
const hasControlCharacter = (value: string): boolean => {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 0x20) return true;
  }
  return false;
};

/**
 * Free text typed into a form (04 §B.5): trimmed, `min`–`max` characters after trimming, no
 * control characters. Every failure carries the field's product message, except an over-long
 * value when `tooLong` is given.
 */
export const freeText = (min: number, max: number, message: string, tooLong = message) =>
  z
    .string({ error: message })
    .trim()
    .min(min, message)
    .max(max, tooLong)
    .refine((value) => !hasControlCharacter(value), message);

/** [Decision] copy for a typed value over its length limit (04 §B.5 limits). */
export const tooLongMessage = (max: number): string => `Use at most ${String(max)} characters.`;
