import type { AdminRole, GstMode } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { priceFromCost } from '@vp/domain';

import { createPinService } from '@/shared/pin';

const pins = createPinService();
let sequence = 0;

/** Test mobiles 6000000001, 6000000002, … stay clear of the demo seed's numbers. */
export const nextMobile = (): string => `6${String(++sequence).padStart(9, '0')}`;

export interface AdminUserInput {
  role?: AdminRole;
  pin?: string;
  active?: boolean;
  name?: string;
  /** A stored hash to use instead of hashing `pin` (e.g. one made with older Argon2 settings). */
  pinHash?: string;
}

/**
 * Inserts a back-office user inside the test transaction. Only one owner may be active, so an
 * active owner first deactivates any other owner (rolled back with the test, like every row).
 */
export async function createAdminUser(db: Database, input: AdminUserInput = {}) {
  const role = input.role ?? 'manager';
  const active = input.active ?? true;
  if (role === 'owner' && active) {
    await db
      .updateTable('platform.admin_users')
      .set({ active: false })
      .where('role', '=', 'owner')
      .where('active', '=', true)
      .execute();
  }
  return db
    .insertInto('platform.admin_users')
    .values({
      mobile: nextMobile(),
      name: input.name ?? (role === 'owner' ? 'Anil Shah' : 'Sunita Rao'),
      role,
      pin_hash: input.pinHash ?? (await pins.hash(input.pin ?? '123456')),
      active,
    })
    .returning(['id', 'mobile', 'name', 'role'])
    .executeTakeFirstOrThrow();
}

export interface StoreSettingsInput {
  approvalPin?: string;
  gstMode?: GstMode;
  gstin?: string | null;
}

/**
 * Gives the settings singleton (made by the required seed) the design's shop details and an
 * approval PIN the test knows. Returns the row's version (`updated_at` in epoch ms).
 */
export async function setStoreSettings(db: Database, input: StoreSettingsInput = {}) {
  const row = await db
    .updateTable('platform.store_settings')
    .set({
      shop_name: 'Veggie Point',
      shop_phone: '+91 98200 12345',
      shop_address: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
      gst_mode: input.gstMode ?? 'none',
      gstin: input.gstin ?? null,
      upi_id: 'veggiepoint@okaxis',
      edit_limit_paise: 50_000,
      owner_approval_pin_hash: await pins.hash(input.approvalPin ?? '1234'),
    })
    .where('id', '=', 1)
    .returning('updated_at')
    .executeTakeFirstOrThrow();
  return row.updated_at.getTime();
}

let cashierSequence = 0;

/** A POS cashier with a known 4-digit PIN (unique test code and name), optionally linked. */
export async function createCashier(
  db: Database,
  input: { pin: string; active?: boolean; name?: string; employeeId?: number },
) {
  const n = ++cashierSequence;
  return db
    .insertInto('staff.cashiers')
    .values({
      code: `CSH-T${String(n).padStart(3, '0')}`,
      name: input.name ?? `Test Cashier ${String(n)}`,
      short_name: `T${String(n)}`,
      role: 'cashier',
      pin_hash: await pins.hash(input.pin),
      active: input.active ?? true,
      employee_id: input.employeeId ?? null,
    })
    .returning(['id', 'code'])
    .executeTakeFirstOrThrow();
}

let terminalSequence = 0;

/** A counter, optionally with a cashier assigned. */
export async function createTerminal(db: Database, input: { assignedCashierId?: number } = {}) {
  const n = ++terminalSequence;
  return db
    .insertInto('staff.terminals')
    .values({
      code: `POS-T${String(n)}`,
      name: `Test Counter ${String(n)}`,
      assigned_cashier_id: input.assignedCashierId ?? null,
    })
    .returning(['id', 'code'])
    .executeTakeFirstOrThrow();
}

/** Sets the next number of an Admin-owned series for one financial year. */
export async function setNumberSeries(
  db: Database,
  seriesKey: 'VP-P',
  fyCode: string,
  nextValue: number,
) {
  await db
    .insertInto('platform.number_series')
    .values({
      series_key: seriesKey,
      fy_code: fyCode,
      next_value: nextValue,
      pad: 6,
      owner_app: 'admin',
    })
    .onConflict((oc) =>
      oc.columns(['series_key', 'fy_code']).doUpdateSet({ next_value: nextValue }),
    )
    .execute();
}

let employeeSequence = 0;

export interface EmployeeInput {
  active?: boolean;
  name?: string;
  salaryPaise?: number;
  emiPaise?: number;
}

/** A staff-list employee (unique test code and mobile), active unless said otherwise. */
export async function createEmployee(db: Database, input: EmployeeInput = {}) {
  const n = ++employeeSequence;
  return db
    .insertInto('staff.employees')
    .values({
      code: `EMP-T${String(n).padStart(3, '0')}`,
      name: input.name ?? `Test Employee ${String(n)}`,
      designation: 'Store manager',
      joined_on: '2025-04-01',
      monthly_salary_paise: input.salaryPaise ?? 2_500_000,
      advance_emi_paise: input.emiPaise ?? 0,
      mobile: `7${String(n).padStart(9, '0')}`,
      status: input.active === false ? 'inactive' : 'active',
    })
    .returning(['id', 'code', 'name', 'mobile'])
    .executeTakeFirstOrThrow();
}

/** The current pay month (the required seed opens the first one). */
export async function currentPayMonth(db: Database) {
  return db
    .selectFrom('staff.pay_periods')
    .select(['month', 'due_on'])
    .where('closed_at', 'is', null)
    .orderBy('month', 'desc')
    .limit(1)
    .executeTakeFirstOrThrow();
}

let paymentSequence = 0;

/** A staff payment as payroll books it (14 §4.4). */
export async function createStaffPayment(
  db: Database,
  input: {
    employeeId: number;
    kind: 'salary' | 'advance' | 'recovery' | 'bonus';
    amountPaise: number;
    payMonth: string;
    paidOn: string;
    createdByUserId: number;
  },
) {
  const n = ++paymentSequence;
  return db
    .insertInto('staff.staff_payments')
    .values({
      code: `SAL-T${String(n).padStart(5, '0')}`,
      employee_id: input.employeeId,
      kind: input.kind,
      pay_month: input.payMonth,
      amount_paise: input.amountPaise,
      paid_on: input.paidOn,
      mode: input.kind === 'recovery' ? 'deducted' : 'cash',
      created_by_user_id: input.createdByUserId,
    })
    .returning(['id', 'code'])
    .executeTakeFirstOrThrow();
}

/** The ten expense categories of the product docs, colours aside (admin/data-model.md). */
const EXPENSE_CATEGORIES = [
  { name: 'Mandi & suppliers', group: 'Stock purchases', payroll: false, recoverable: false },
  { name: 'Salaries & wages', group: 'Staff', payroll: true, recoverable: false },
  { name: 'Staff advances', group: 'Staff', payroll: true, recoverable: true },
  { name: 'Rent', group: 'Rent & utilities', payroll: false, recoverable: false },
  { name: 'Electricity & water', group: 'Rent & utilities', payroll: false, recoverable: false },
  { name: 'Transport & fuel', group: 'Running costs', payroll: false, recoverable: false },
  { name: 'Packaging & bags', group: 'Running costs', payroll: false, recoverable: false },
  { name: 'Repairs & maintenance', group: 'Running costs', payroll: false, recoverable: false },
  { name: 'Phone & internet', group: 'Running costs', payroll: false, recoverable: false },
  { name: 'Tea, snacks & misc', group: 'Running costs', payroll: false, recoverable: false },
] as const;

/**
 * The expense categories, added when the required seed has not (it waits for the design's
 * colours, so these have a placeholder colour). Returns their ids by short name.
 */
export async function expenseCategories(db: Database) {
  await db
    .insertInto('finance.expense_categories')
    .values(
      EXPENSE_CATEGORIES.map((c, i) => ({
        id: i + 1,
        name: c.name,
        group_name: c.group,
        color: 'test',
        is_payroll: c.payroll,
        is_recoverable: c.recoverable,
        sort_order: i + 1,
      })),
    )
    .onConflict((oc) => oc.doNothing())
    .execute();
  const rows = await db.selectFrom('finance.expense_categories').select(['id', 'name']).execute();
  const id = (name: string): number => {
    const row = rows.find((r) => r.name === name);
    if (!row) throw new Error(`no expense category ${name}`);
    return row.id;
  };
  return {
    mandi: id('Mandi & suppliers'),
    salaries: id('Salaries & wages'),
    advances: id('Staff advances'),
    rent: id('Rent'),
    repairs: id('Repairs & maintenance'),
    tea: id('Tea, snacks & misc'),
  };
}

let expenseSequence = 0;

/** A manual expense written straight to the table (paid unless said otherwise). */
export async function createExpense(
  db: Database,
  input: {
    categoryId: number;
    enteredByUserId: number;
    date: string;
    payee?: string;
    amountPaise?: number;
    status?: 'paid' | 'unpaid';
    dueOn?: string;
    reference?: string;
    photoFileId?: string;
  },
) {
  const n = ++expenseSequence;
  const status = input.status ?? 'paid';
  return db
    .insertInto('finance.expenses')
    .values({
      code: `EXP-T${String(n).padStart(4, '0')}`,
      expense_date: input.date,
      category_id: input.categoryId,
      payee: input.payee ?? `Test payee ${String(n)}`,
      amount_paise: input.amountPaise ?? 10_000,
      mode: 'cash',
      reference: input.reference ?? '',
      status,
      due_on: status === 'unpaid' ? (input.dueOn ?? input.date) : null,
      paid_on: status === 'paid' ? input.date : null,
      photo_file_id: input.photoFileId ?? null,
      entered_by_user_id: input.enteredByUserId,
    })
    .returning(['id', 'code', 'updated_at'])
    .executeTakeFirstOrThrow();
}

let fileSequence = 0;

/** A stored bill photo's row (the bytes are not needed by the expense endpoints). */
export async function createFile(db: Database, input: { createdByUserId: number }) {
  const n = ++fileSequence;
  return db
    .insertInto('platform.files')
    .values({
      storage_key: `expense-photos/test/${String(Date.now())}-${String(n)}.jpg`,
      mime_type: 'image/jpeg',
      size_bytes: 1_234,
      sha256: Buffer.alloc(32, n),
      created_by_user_id: input.createdByUserId,
    })
    .returning(['id'])
    .executeTakeFirstOrThrow();
}

/** The seven product categories of the docs (admin/data-model.md), with a placeholder icon. */
const PRODUCT_CATEGORIES = [
  'Vegetables',
  'Leafy',
  'Fruits',
  'Dairy',
  'Staples',
  'Oil & Ghee',
  'Snacks',
] as const;

/** The product categories, added when the required seed has not (it waits for the icons). */
export async function productCategories(db: Database) {
  await db
    .insertInto('catalog.categories')
    .values(
      PRODUCT_CATEGORIES.map((name, i) => ({ id: i + 1, name, icon: 'test', sort_order: i + 1 })),
    )
    .onConflict((oc) => oc.doNothing())
    .execute();
  const rows = await db.selectFrom('catalog.categories').select(['id', 'name']).execute();
  const id = (name: string): number => {
    const row = rows.find((r) => r.name === name);
    if (!row) throw new Error(`no category ${name}`);
    return row.id;
  };
  return { vegetables: id('Vegetables'), leafy: id('Leafy'), fruits: id('Fruits') };
}

let productSequence = 0;

/** A product (₹28 at 40 % → ₹39 unless said otherwise) and its stock level. */
export async function createProduct(
  db: Database,
  input: {
    categoryId: number;
    name?: string;
    costPaise?: number;
    marginPct?: number;
    pricePaise?: number;
    mrpPaise?: number;
    trackStock?: boolean;
    available?: boolean;
    onHandMilli?: number;
    mismatch?: boolean;
  },
) {
  const n = ++productSequence;
  const costPaise = input.costPaise ?? 2_800;
  const marginPct = input.marginPct ?? 40;
  const row = await db
    .insertInto('catalog.products')
    .values({
      name: input.name ?? `Test product ${String(n)}`,
      category_id: input.categoryId,
      unit: 'kg',
      cost_paise: costPaise,
      margin_pct: marginPct,
      price_paise: input.pricePaise ?? priceFromCost(costPaise, marginPct),
      mrp_paise: input.mrpPaise ?? null,
      track_stock: input.trackStock ?? true,
      available: input.available ?? true,
    })
    .returning(['id', 'name', 'updated_at'])
    .executeTakeFirstOrThrow();
  await db
    .updateTable('inventory.stock_levels')
    .set({
      on_hand_milli: input.onHandMilli ?? 0,
      mismatch: input.mismatch ?? false,
      mismatch_since: input.mismatch ? new Date() : null,
    })
    .where('product_id', '=', row.id)
    .execute();
  return row;
}

/** A customer, owing `udhaarDuePaise` (0 by default). */
export async function createCustomer(
  db: Database,
  input: { udhaarDuePaise?: number; name?: string } = {},
) {
  return db
    .insertInto('customers.customers')
    .values({
      mobile: nextMobile(),
      name: input.name ?? 'Mr. Khan',
      name_is_placeholder: false,
      last_seen_at: new Date(),
      udhaar_due_paise: input.udhaarDuePaise ?? 0,
    })
    .returning(['id', 'udhaar_due_paise'])
    .executeTakeFirstOrThrow();
}

/** A day-close record, as the owner approved it; closed unless said otherwise. */
export async function createDayClose(
  db: Database,
  input: { businessDate: string; approvedByUserId: number; status?: 'closed' | 'reopened' },
) {
  return db
    .insertInto('finance.day_closes')
    .values({
      business_date: input.businessDate,
      opening_float_paise: 200_000,
      expected_cash_paise: 500_000,
      counted_cash_paise: 500_000,
      denominations: JSON.stringify({ '500': 10 }),
      difference_paise: 0,
      upi_total_paise: 0,
      status: input.status ?? 'closed',
      approved_by_user_id: input.approvedByUserId,
      approved_at: new Date(),
    })
    .returning(['id', 'status'])
    .executeTakeFirstOrThrow();
}
