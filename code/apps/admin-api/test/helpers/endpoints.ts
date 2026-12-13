import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { adminContracts } from '@vp/admin-contracts';
import type { EndpointContract } from '@vp/api-core';
import type { Logger } from '@vp/server-core';
import type { LightMyRequestResponse } from 'fastify';
import { expect, vi } from 'vitest';

import { buildApp } from '@/app';
import { generateSetupKey } from '@/shared/setup-key';

import { createTestContainer, testEnvSource } from './build-test-app';
import {
  createAdminUser,
  createCashier,
  createCustomer,
  createDayClose,
  createEmployee,
  createExpense,
  createProduct,
  createStaffPayment,
  createTerminal,
  currentPayMonth,
  expenseCategories,
  nextMobile,
  productCategories,
  setStoreSettings,
} from './factories';
import { fixedClock } from './fixed-clock';
import { CLIENT_HEADERS, loginCookie } from './login';
import { createBill, signIn } from './pos-factories';
import { openTestDb, type TestDb } from './test-db';

/**
 * Every endpoint of the Admin contract with a valid request, for the checks that cover all of
 * them: who may call it (04 §F.3 I5) and what the Manager never gets (I4).
 */
export type EndpointName = keyof typeof adminContracts;
export type Role = 'owner' | 'manager' | 'none';

const isEndpointName = (name: string): name is EndpointName => name in adminContracts;
export const ENDPOINT_NAMES = Object.keys(adminContracts).filter(isEndpointName);

const OWNER_PIN = '482913';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const filesDir = path.resolve(testEnvSource.FILES_DIR);

/** A bill photo as an upload stores it: the bytes under FILES_DIR and their files row. */
async function storePhoto(tdb: TestDb, createdByUserId: number, folder = 'expense-photos') {
  const storageKey = `${folder}/test/${randomUUID()}.jpg`;
  const full = path.join(filesDir, storageKey);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, JPEG);
  const row = await tdb.db
    .insertInto('platform.files')
    .values({
      storage_key: storageKey,
      mime_type: 'image/jpeg',
      size_bytes: JPEG.length,
      sha256: createHash('sha256').update(JPEG).digest(),
      created_by_user_id: createdByUserId,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { id: row.id, full };
}

/** The rows the requests below act on. */
async function createScenario(tdb: TestDb, today: string) {
  const db = tdb.db;
  const owner = await createAdminUser(db, { role: 'owner', pin: OWNER_PIN });
  const manager = await createAdminUser(db);
  const otherManager = await createAdminUser(db);
  const settingsVersion = await setStoreSettings(db);

  const categories = await productCategories(db);
  const tracked = await createProduct(db, {
    categoryId: categories.vegetables,
    costPaise: 2_837,
    marginPct: 43,
    onHandMilli: 2_000,
    mismatch: true,
  });
  const loose = await createProduct(db, { categoryId: categories.leafy, trackStock: false });
  const customer = await createCustomer(db, { udhaarDuePaise: 120_000 });

  const period = await currentPayMonth(db);
  const employee = await createEmployee(db, { salaryPaise: 1_777_100, emiPaise: 43_200 });
  const payment = { employeeId: employee.id, payMonth: period.month, createdByUserId: owner.id };
  await createStaffPayment(db, {
    ...payment,
    kind: 'advance',
    amountPaise: 123_400,
    paidOn: `${period.month.slice(0, 8)}01`,
  });
  const { updated_at: employeeUpdatedAt } = await db
    .selectFrom('staff.employees')
    .select('updated_at')
    .where('id', '=', employee.id)
    .executeTakeFirstOrThrow();
  const cashier = await createCashier(db, { pin: '7391' });
  const disabledCashier = await createCashier(db, { pin: '7393', active: false });
  const terminal = await createTerminal(db);
  const session = await signIn(tdb, terminal.id, cashier.id, new Date(`${today}T03:00:00Z`));
  const sale = await createBill(tdb, {
    terminalId: terminal.id,
    cashierId: cashier.id,
    sessionId: session.id,
    businessDate: today,
    createdAt: new Date(`${today}T04:00:00Z`),
    lines: [
      { productId: tracked.id, name: 'Tomato', unit: 'kg', pricePaise: 4_000, qtyMilli: 1_250 },
    ],
  });
  const closedDay = '2020-01-31';
  await createDayClose(db, { businessDate: closedDay, approvedByUserId: owner.id });

  const cats = await expenseCategories(db);
  const photo = await storePhoto(tdb, owner.id);
  const expense = { enteredByUserId: owner.id, date: today };
  const paid = await createExpense(db, { ...expense, categoryId: cats.tea, photoFileId: photo.id });
  const bill = await createExpense(db, { ...expense, categoryId: cats.rent, status: 'unpaid' });
  // A product photo of the tracked product (spec 16): picture and thumbnail.
  const productPhoto = await storePhoto(tdb, owner.id, 'product-photos');
  const productThumb = await storePhoto(tdb, owner.id, 'product-photos');
  await db
    .insertInto('catalog.product_photos')
    .values({
      product_id: tracked.id,
      position: 0,
      file_id: productPhoto.id,
      thumb_file_id: productThumb.id,
      created_by_user_id: owner.id,
    })
    .execute();

  return {
    today,
    owner,
    manager,
    otherManager,
    settingsVersion,
    categories,
    tracked: { id: tracked.id, version: tracked.updated_at.getTime() },
    loose,
    customer,
    employee: { ...employee, version: employeeUpdatedAt.getTime() },
    cashier,
    disabledCashier,
    sale: { billNo: sale.bill_no },
    terminal: { id: terminal.id, code: terminal.code, version: terminal.updated_at.getTime() },
    closedDay,
    cats,
    photo,
    productPhoto,
    productThumb,
    paid: { code: paid.code, version: paid.updated_at.getTime() },
    bill: { code: bill.code, version: bill.updated_at.getTime() },
  };
}
export type Scenario = Awaited<ReturnType<typeof createScenario>>;

export interface EndpointRequest {
  params?: Record<string, string | number>;
  query?: Record<string, string>;
  body?: object;
  /** Sent as `If-Match`. */
  version?: number;
  headers?: Record<string, string>;
}

/** A multipart form with one photo, as the browser sends it. */
function photoForm(): EndpointRequest {
  const boundary = 'vp-endpoints';
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="bill"\r\n` +
          'Content-Type: image/jpeg\r\n\r\n',
      ),
      JPEG,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  };
}

/** A product photo upload (#98): the square picture and its thumbnail. */
function productPhotoForm(): EndpointRequest {
  const boundary = 'vp-endpoints';
  const part = (name: string) =>
    Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${name}.jpg"\r\n` +
          'Content-Type: image/jpeg\r\n\r\n',
      ),
      JPEG,
      Buffer.from('\r\n'),
    ]);
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat([part('photo'), part('thumb'), Buffer.from(`--${boundary}--\r\n`)]),
  };
}

const none = (): EndpointRequest => ({});

/** The owner setup key of the endpoints app (spec 17 §2); each call is undone, so it stays unused. */
const RECOVERY = generateSetupKey();

/** One valid request per endpoint (`payEmployee`: the kind the Manager may pay too). */
export const REQUESTS: Record<EndpointName, (s: Scenario) => EndpointRequest> = {
  login: (s) => ({ body: { mobile: s.owner.mobile, pin: OWNER_PIN } }),
  logout: none,
  me: none,
  // The new PIN is the owner's PIN, so the scenario's owner keeps signing in.
  recoverOwnerPin: () => ({
    body: { newPin: OWNER_PIN, confirmPin: OWNER_PIN, setupKey: RECOVERY.key },
  }),

  getDashboardAttention: none,

  listPrices: none,
  previewDailyCosts: (s) => ({ body: { items: [{ productId: s.tracked.id, costPaise: 3_000 }] } }),
  saveDailyCosts: (s) => ({ body: { items: [{ productId: s.tracked.id, costPaise: 3_000 }] } }),
  setAvailability: (s) => ({ params: { id: s.loose.id }, body: { available: false } }),

  listCategories: none,
  listProducts: none,
  getProduct: (s) => ({ params: { id: s.tracked.id } }),
  createProduct: (s) => ({
    body: {
      name: `Endpoint product ${randomUUID().slice(0, 8)}`,
      costPaise: 2_000,
      marginPct: 40,
      categoryId: s.categories.vegetables,
      unit: 'kg',
      trackStock: true,
    },
  }),
  updateProduct: (s) => ({
    params: { id: s.tracked.id },
    body: { nameHi: 'Tamatar' },
    version: s.tracked.version,
  }),
  archiveProduct: (s) => ({ params: { id: s.tracked.id } }),
  updateMargins: (s) => ({ body: { items: [{ productId: s.tracked.id, marginPct: 45 }] } }),

  getStockOverview: none,
  receiveStock: (s) => ({ body: { productId: s.tracked.id, qtyMilli: 1_000 } }),
  recordWastage: (s) => ({
    body: { productId: s.tracked.id, qtyMilli: 1_000, reason: 'spoiled' },
  }),
  listWastage: none,
  listMismatches: none,
  countStock: (s) => ({ body: { productId: s.tracked.id, countedMilli: 9_000 } }),

  listCustomers: () => ({ query: { filter: 'all', sort: '-lastSeenAt' } }),
  getCustomer: (s) => ({ params: { id: s.customer.id } }),
  getCustomerLedger: (s) => ({ params: { id: s.customer.id } }),
  listCustomerBills: (s) => ({ params: { id: s.customer.id } }),
  getDashboardSummary: () => ({ query: { range: 'today' } }),
  getTopProducts: (s) => ({ query: { date: s.today } }),
  getSalesByHour: (s) => ({ query: { date: s.today } }),
  getMoneyFlow: () => ({ query: { range: 'last_7_days' } }),
  getDailySalesReport: (s) => ({ query: { from: s.today, to: s.today } }),
  getPaymentModesReport: (s) => ({ query: { from: s.today, to: s.today } }),
  getWastageReport: (s) => ({ query: { from: s.today, to: s.today } }),
  getStaffOverview: () => ({}),
  receiveUdhaarPayment: (s) => ({ params: { id: s.customer.id }, body: { amountPaise: 50_000 } }),

  getPaymentsSummary: (s) => ({ query: { date: s.today } }),
  listUpiReceipts: (s) => ({ query: { date: s.today } }),
  getDayClose: (s) => ({ params: { date: s.today } }),
  approveDayClose: (s) => ({
    body: {
      businessDate: s.today,
      openingFloatPaise: 200_000,
      denominations: {
        '500': 4,
        '200': 0,
        '100': 0,
        '50': 1,
        '20': 0,
        '10': 0,
        '5': 0,
        '2': 0,
        '1': 0,
      },
      differenceReason: 'other',
    },
  }),
  reopenDayClose: (s) => ({ params: { date: s.closedDay }, body: {} }),

  listEmployees: none,
  getEmployee: (s) => ({ params: { code: s.employee.code } }),
  addEmployee: (s) => ({
    body: {
      name: 'Endpoint Employee',
      mobile: nextMobile(),
      monthlySalaryPaise: 1_500_000,
      joinedOn: s.today,
      designation: 'cashier',
      createPosLogin: false,
    },
  }),
  updateEmployee: (s) => ({
    params: { code: s.employee.code },
    body: { shiftText: '9 am – 6 pm' },
    version: s.employee.version,
  }),

  payEmployee: (s) => ({
    params: { code: s.employee.code },
    body: { kind: 'advance', amountPaise: 50_000, mode: 'cash' },
  }),
  setAdvanceEmi: (s) => ({
    params: { code: s.employee.code },
    body: { advanceEmiPaise: 10_000 },
  }),
  listPayPeriods: none,
  openPayPeriod: (s) => ({ body: { month: s.today } }),
  payAdvance: (s) => ({
    body: {
      employeeCode: s.employee.code,
      amountPaise: 50_000,
      reason: 'School fees',
      recoveryMonths: 2,
      mode: 'cash',
    },
  }),
  listAdvances: none,
  listRunningAdvances: none,
  listAdvanceEmployeeOptions: none,

  listExpenseCategories: none,
  getExpensesOverview: none,
  listExpenses: none,
  exportExpensesCsv: none,
  findExpenseDuplicate: (s) => ({
    query: { payee: 'Vashi APMC', amountPaise: '125000', date: s.today },
  }),
  getExpense: (s) => ({ params: { code: s.paid.code } }),
  createExpense: (s) => ({
    body: {
      payee: `Endpoint payee ${randomUUID().slice(0, 8)}`,
      amountPaise: 12_300,
      date: s.today,
      status: 'paid',
      categoryId: s.cats.tea,
      mode: 'cash',
    },
  }),
  updateExpense: (s) => ({
    params: { code: s.paid.code },
    body: { note: 'Checked' },
    version: s.paid.version,
  }),
  markExpensePaid: (s) => ({
    params: { code: s.bill.code },
    body: { paidOn: s.today, mode: 'upi' },
    version: s.bill.version,
  }),
  deleteExpense: (s) => ({ params: { code: s.paid.code }, version: s.paid.version }),
  uploadExpensePhoto: photoForm,
  uploadProductPhoto: productPhotoForm,
  getProductPhoto: (s) => ({ params: { fileId: s.productPhoto.id } }),
  getExpensePhoto: (s) => ({ params: { fileId: s.photo.id } }),
  getExpenseBudgets: none,
  updateExpenseBudgets: (s) => ({
    body: { items: [{ categoryId: s.cats.tea, monthlyBudgetPaise: 160_000 }] },
  }),

  listBills: (s) => ({ query: { from: s.today, to: s.today, include: 'edits' } }),
  getBill: (s) => ({ params: { billNo: s.sale.billNo } }),
  reprintBill: (s) => ({ params: { billNo: s.sale.billNo } }),

  listTerminals: none,
  createTerminal: () => ({ body: { name: 'Counter Back' } }),
  updateTerminal: (s) => ({
    params: { code: s.terminal.code },
    body: { location: 'Back door' },
    version: s.terminal.version,
  }),
  assignTerminalCashier: (s) => ({
    params: { code: s.terminal.code },
    body: { cashierCode: s.cashier.code },
  }),
  lockTerminal: (s) => ({ params: { code: s.terminal.code } }),
  unlockTerminal: (s) => ({ params: { code: s.terminal.code } }),
  signOutTerminal: (s) => ({ params: { code: s.terminal.code } }),
  createPairingCode: (s) => ({ params: { code: s.terminal.code } }),
  unpairTerminal: (s) => ({ params: { code: s.terminal.code } }),
  listCashiers: none,
  createCashier: () => ({ body: { name: 'Ravi Kumar', role: 'cashier' } }),
  enableCashier: (s) => ({ params: { code: s.disabledCashier.code } }),
  disableCashier: (s) => ({ params: { code: s.cashier.code } }),
  resetCashierPin: (s) => ({ params: { code: s.cashier.code } }),

  getPermissionMatrix: none,
  createManagerLogin: () => ({ body: { name: 'Endpoint Manager', mobile: nextMobile() } }),
  resetManagerPin: (s) => ({ params: { id: s.otherManager.id } }),
  deactivateManager: (s) => ({ params: { id: s.otherManager.id } }),

  getSettings: none,
  updateSettings: (s) => ({
    body: { shopName: 'Veggie Point Andheri' },
    version: s.settingsVersion,
  }),
  changeOwnerApprovalPin: () => ({ body: { currentPin: OWNER_PIN, newPin: '8642' } }),

  listActivity: none,
  streamEvents: none,
};

const CONTRACTS: Readonly<Record<EndpointName, EndpointContract>> = adminContracts;

/** The endpoint's own success status: 200, 201 or 204. */
export function successOf(name: EndpointName): number {
  const status = Object.keys(CONTRACTS[name].response)
    .map(Number)
    .find((s) => s < 300);
  if (status === undefined) throw new Error(`${name} has no 2xx response`);
  return status;
}

export interface Endpoints {
  scenario: Scenario;
  /** Sends one request and undoes what it changed, so every call starts from the same rows. */
  call(role: Role, name: EndpointName, request?: EndpointRequest): Promise<LightMyRequestResponse>;
  close(): Promise<void>;
}

/** The app with the scenario above, a signed-in owner and a signed-in Manager. */
export async function openEndpoints({ logger }: { logger?: Logger } = {}): Promise<Endpoints> {
  const tdb = await openTestDb({ withPos: true });
  // The first day of the month after the open pay month: that month may be opened (review F-19).
  const open = new Date(`${(await currentPayMonth(tdb.db)).month}T00:00:00Z`);
  open.setUTCMonth(open.getUTCMonth() + 1);
  const today = open.toISOString().slice(0, 10);
  const container = createTestContainer({
    db: tdb.db,
    clock: fixedClock(`${today}T06:00:00.000Z`),
    env: { OWNER_RECOVERY_KEY_HASH: RECOVERY.hash },
    ...(logger ? { logger } : {}),
  });
  const hub = container.events.hub;
  const app = await buildApp(container);
  const scenario = await createScenario(tdb, today);
  const cookies = {
    none: undefined,
    manager: await loginCookie(app, scenario.manager.mobile),
    owner: await loginCookie(app, scenario.owner.mobile, OWNER_PIN),
  };

  async function send(role: Role, name: EndpointName, request: EndpointRequest) {
    const contract = CONTRACTS[name];
    const cookie = cookies[role];
    const response = app.inject({
      method: contract.method,
      url: contract.path.replace(/\{(\w+)\}/g, (_match, key: string) =>
        encodeURIComponent(String(request.params?.[key])),
      ),
      headers: {
        ...CLIENT_HEADERS,
        'idempotency-key': randomUUID(),
        ...(cookie === undefined ? {} : { cookie }),
        ...(request.version === undefined ? {} : { 'if-match': `"${String(request.version)}"` }),
        ...request.headers,
      },
      ...(request.query === undefined ? {} : { query: request.query }),
      ...(request.body === undefined ? {} : { payload: request.body }),
    });
    if (name === 'streamEvents' && role !== 'none') {
      // A stream stays open until the hub ends it.
      await vi.waitFor(() => {
        expect(hub.size).toBe(1);
      });
      hub.closeAll();
    }
    return response;
  }

  // Part of the salary is paid through the API, so the payments carry their real notes: the
  // recovery (₹432 of the ₹1,234 advance) and "Part payment · ₹14,006 balance".
  const salary = await send('owner', 'payEmployee', {
    ...REQUESTS.payEmployee(scenario),
    body: { kind: 'salary', amountPaise: 333_300, mode: 'cash' },
  });
  if (salary.statusCode !== 201) throw new Error(`salary not paid: ${salary.body}`);
  // Some wastage today, whose cost the Manager must not get (review F-15).
  const wasted = await send('owner', 'recordWastage', REQUESTS.recordWastage(scenario));
  if (wasted.statusCode !== 201) throw new Error(`wastage not recorded: ${wasted.body}`);

  /** Uploaded bytes are not part of the transaction. */
  async function removeUploads(): Promise<void> {
    const uploads = await tdb.db
      .selectFrom('platform.files')
      .select('storage_key')
      .where('created_by_user_id', 'in', [scenario.owner.id, scenario.manager.id])
      .where('id', 'not in', [
        scenario.photo.id,
        scenario.productPhoto.id,
        scenario.productThumb.id,
      ])
      .execute();
    await Promise.all(uploads.map((f) => rm(path.join(filesDir, f.storage_key), { force: true })));
  }

  return {
    scenario,
    call: (role, name, request = REQUESTS[name](scenario)) =>
      tdb.undone(async () => {
        const res = await send(role, name, request);
        await removeUploads();
        return res;
      }),
    close: async () => {
      await rm(scenario.photo.full, { force: true });
      await app.close();
      await tdb.rollback();
    },
  };
}
