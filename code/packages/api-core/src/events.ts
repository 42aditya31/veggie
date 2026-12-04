import { z } from 'zod';

/**
 * Real-time event payloads (13 §7): one schema per event type, shared by every emitter and by
 * both frontends. Payloads carry ids and change kinds only, never cost, margin, salary, PINs or
 * pairing codes (04 §C.16.3). Types are added with the feature that first emits them.
 */

/** Settings that changed (04 §C.16.3, #88 and #89). The POS rereads them at the next use. */
export const SETTINGS_FIELDS = [
  'shopName',
  'shopPhone',
  'shopAddress',
  'gstMode',
  'gstin',
  'upiId',
  'editLimit',
  'ownerApprovalPin',
] as const;
export const SettingsUpdatedPayload = z.object({ fields: z.array(z.enum(SETTINGS_FIELDS)) });

/** Staff list, payroll and pay months changed (04 §C.16.3, #44–#47, #49, #50). */
export const StaffChangedPayload = z.object({
  employeeCode: z.string().optional(),
  change: z.enum([
    'employee_created',
    'employee_updated',
    'payment',
    'advance',
    'emi',
    'pay_period_opened',
  ]),
  /** The pay month opened (`YYYY-MM-01`), for `pay_period_opened`. */
  month: z.string().optional(),
});

/** What changed on products (04 §C.16.3); never cost or margin values (forwarded to counters). */
export const PRODUCT_FIELDS = [
  'cost',
  'price',
  'margin',
  'details',
  'availability',
  'stock_tracking',
  'favourite',
  'created',
  'archived',
] as const;
export const ProductUpdatedPayload = z.object({
  productIds: z.array(z.number().int()).min(1),
  fields: z.array(z.enum(PRODUCT_FIELDS)).min(1),
});

/** A day was closed or reopened (04 §C.16.3 ★). */
export const DayCloseChangedPayload = z.object({
  businessDate: z.iso.date(),
  status: z.enum(['closed', 'reopened']),
});

/** A customer changed (13 §7.1 canonical union): the Admin takes udhaar payments, the POS the rest. */
export const CustomerUpdatedPayload = z.object({
  customerId: z.number().int(),
  change: z.enum(['created', 'visit', 'udhaar_payment']),
  /** `VP-P-…` for `udhaar_payment`. */
  receiptCode: z.string().optional(),
});

/** Stock moved (13 §7.1 canonical union): Admin reasons and the POS's sale and bill edit. */
export const StockChangedPayload = z.object({
  productIds: z.array(z.number().int()).min(1),
  reason: z.enum([
    'receive',
    'wastage',
    'count_correction',
    'product_form',
    'opening',
    'sale',
    'bill_edit',
  ]),
  /** The bill number for `sale` / `bill_edit`. */
  ref: z.string().optional(),
  /** Products this change newly flagged for a count. */
  mismatchRaised: z.array(z.number().int()).optional(),
});

/** Expenses or budgets changed (04 #60–#63, #67); `expenseCode` is null for budgets. */
export const ExpenseChangedPayload = z.object({
  expenseCode: z.string().nullable(),
  change: z.enum(['created', 'updated', 'paid', 'deleted', 'budgets']),
});

/** A POS login changed (04 §C.16.3); the POS sign-in list reloads it. */
export const CashierUpdatedPayload = z.object({
  cashierCode: z.string(),
  change: z.enum(['created', 'enabled', 'disabled', 'pin_reset']),
});

/** A counter changed (13 §7.1): the last two fields always carry the counter's current values. */
export const TerminalUpdatedPayload = z.object({
  terminalCode: z.string(),
  changes: z.array(
    z.enum([
      'created',
      'details',
      'assigned_cashier',
      'locked',
      'session_epoch',
      'device_epoch',
      'pairing_code',
    ]),
  ),
  assignedCashierCode: z.string().nullable(),
  locked: z.boolean(),
});

/**
 * One SSE message's data (13 §7): `id: <seq>`, `event: <type>`, `data: <SseEnvelope as JSON>`.
 * Clients treat events as hints to refetch and ignore types they do not know.
 */
export const SseEnvelope = z.object({
  seq: z.number().int().nonnegative(),
  type: z.string(),
  at: z.iso.datetime(),
  entity: z.object({ type: z.string(), id: z.string() }),
  payload: z.unknown(),
});
export type SseEnvelope = z.infer<typeof SseEnvelope>;

/** Sent instead of a replay that is no longer possible: the client refetches everything (13 §7). */
export const RESYNC_REQUIRED = 'resync.required';

/** Payload schema by event type: the outbox validates against it before insert. */
export const EVENT_PAYLOADS = {
  'settings.updated': SettingsUpdatedPayload,
  'staff.changed': StaffChangedPayload,
  'expense.changed': ExpenseChangedPayload,
  'product.updated': ProductUpdatedPayload,
  'customer.updated': CustomerUpdatedPayload,
  'day_close.changed': DayCloseChangedPayload,
  'stock.changed': StockChangedPayload,
  'cashier.updated': CashierUpdatedPayload,
  'terminal.updated': TerminalUpdatedPayload,
} as const;

export type AppEventType = keyof typeof EVENT_PAYLOADS;
export type AppEventPayload<T extends AppEventType> = z.infer<(typeof EVENT_PAYLOADS)[T]>;
