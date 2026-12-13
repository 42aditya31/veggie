// 04 §F.3 I5: every endpoint × {owner, Manager, no session}. Who may call what is written out from
// the permission column of 04 §C.0.4, not read from the code, so a route or a role that becomes
// too open (or too closed) fails. Every request is valid: a call that is let in gets its 2xx.
import { ErrorEnvelope } from '@vp/api-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  ENDPOINT_NAMES,
  type EndpointName,
  type EndpointRequest,
  type Endpoints,
  openEndpoints,
  REQUESTS,
  type Role,
  type Scenario,
  successOf,
} from '../helpers/endpoints';

type Access = 'anyone' | 'signed in' | 'owner only';
const ROLES: readonly Role[] = ['none', 'manager', 'owner'];
const LET_IN: Record<Access, readonly Role[]> = {
  anyone: ['none', 'manager', 'owner'],
  'signed in': ['manager', 'owner'],
  'owner only': ['owner'],
};

/** Every row of 04 §C.0.4 that is built; the type makes each new endpoint add its own. */
const ACCESS: Record<EndpointName, Access> = {
  // Auth & shell
  login: 'anyone',
  logout: 'anyone',
  me: 'signed in',
  recoverOwnerPin: 'anyone', // the setup key is the check (spec 17 §2)
  // Dashboard
  getDashboardSummary: 'signed in', // dashboard:view
  getDashboardAttention: 'signed in', // dashboard:view
  getTopProducts: 'signed in', // dashboard:view
  getSalesByHour: 'signed in', // dashboard:view
  getMoneyFlow: 'signed in', // dashboard:view
  // Prices & stock
  listPrices: 'signed in', // prices:enter_daily_cost
  previewDailyCosts: 'signed in', // prices:enter_daily_cost
  saveDailyCosts: 'signed in', // prices:enter_daily_cost
  setAvailability: 'signed in', // prices:toggle_availability
  // Products
  listCategories: 'signed in',
  listProducts: 'signed in',
  getProduct: 'signed in',
  createProduct: 'owner only', // products:edit_pricing
  updateProduct: 'signed in', // products:edit_details
  uploadProductPhoto: 'signed in', // products:edit_details (spec 16)
  getProductPhoto: 'signed in', // a product uses it (spec 16)
  archiveProduct: 'owner only', // products:edit_pricing
  updateMargins: 'owner only', // products:edit_pricing
  // Stock & wastage
  getStockOverview: 'signed in',
  receiveStock: 'signed in', // stock:adjust
  recordWastage: 'signed in', // stock:adjust
  listWastage: 'signed in',
  listMismatches: 'signed in',
  countStock: 'signed in', // stock:adjust
  // Customers
  listCustomers: 'signed in', // customers:view
  getCustomer: 'signed in', // customers:view
  getCustomerLedger: 'signed in', // customers:view
  listCustomerBills: 'signed in', // customers:view
  receiveUdhaarPayment: 'signed in', // customers:receive_payment
  // Payments & day close
  getPaymentsSummary: 'signed in', // day_close:approve
  listUpiReceipts: 'signed in', // day_close:approve
  getDayClose: 'signed in', // day_close:approve
  approveDayClose: 'signed in', // day_close:approve
  reopenDayClose: 'owner only', // day_close:reopen
  // Reports
  getDailySalesReport: 'signed in', // reports:view
  getPaymentModesReport: 'signed in', // reports:view
  getWastageReport: 'signed in', // reports:view
  // Employees
  listEmployees: 'signed in', // employees:view
  getEmployee: 'signed in', // employees:view
  addEmployee: 'owner only', // employees:manage
  updateEmployee: 'owner only', // employees:manage
  // Payroll & advances
  payEmployee: 'signed in', // advances:pay (salary and bonus: see below)
  setAdvanceEmi: 'owner only', // advances:change_emi
  listPayPeriods: 'signed in', // employees:view
  openPayPeriod: 'owner only', // payroll:pay
  payAdvance: 'signed in', // advances:pay
  listAdvances: 'signed in', // expenses:view
  listRunningAdvances: 'signed in', // expenses:view
  listAdvanceEmployeeOptions: 'signed in', // advances:pay
  // Expenses & budgets
  listExpenseCategories: 'signed in', // expenses:view
  getExpensesOverview: 'signed in', // expenses:view
  listExpenses: 'signed in', // expenses:view
  exportExpensesCsv: 'signed in', // expenses:export
  findExpenseDuplicate: 'signed in', // expenses:write
  getExpense: 'signed in', // expenses:view
  createExpense: 'signed in', // expenses:write
  updateExpense: 'signed in', // expenses:write
  markExpensePaid: 'signed in', // expenses:write
  deleteExpense: 'owner only', // expenses:delete
  uploadExpensePhoto: 'signed in', // expenses:write
  getExpensePhoto: 'signed in', // expenses:view
  getExpenseBudgets: 'signed in', // expenses:view
  updateExpenseBudgets: 'owner only', // budgets:edit
  // Cashiers & POS
  listTerminals: 'signed in', // pos_admin:manage (Manager has every control here, C8)
  createTerminal: 'signed in',
  updateTerminal: 'signed in',
  assignTerminalCashier: 'signed in',
  lockTerminal: 'signed in',
  unlockTerminal: 'signed in',
  signOutTerminal: 'signed in',
  createPairingCode: 'signed in',
  unpairTerminal: 'signed in',
  listCashiers: 'signed in',
  createCashier: 'signed in',
  enableCashier: 'signed in',
  disableCashier: 'signed in',
  resetCashierPin: 'signed in', // pos_admin:manage
  // Invoices
  listBills: 'signed in', // invoices:view
  getBill: 'signed in', // invoices:view
  reprintBill: 'signed in', // invoices:reprint
  // Staff & roles
  getStaffOverview: 'owner only', // staff:manage
  getPermissionMatrix: 'owner only', // staff:manage
  createManagerLogin: 'owner only', // staff:manage
  resetManagerPin: 'owner only', // staff:manage
  deactivateManager: 'owner only', // staff:manage
  // Settings
  getSettings: 'signed in',
  updateSettings: 'owner only', // settings:edit
  changeOwnerApprovalPin: 'owner only', // settings:edit
  // Activity & events
  listActivity: 'signed in',
  streamEvents: 'signed in',
};

/** Where the answer depends on the input (#17 by field, #46 by kind). */
const BY_INPUT: readonly {
  name: EndpointName;
  input: string;
  body: object;
  access: Access;
}[] = [
  // products:edit_pricing
  { name: 'updateProduct', input: 'cost', body: { costPaise: 2_900 }, access: 'owner only' },
  { name: 'updateProduct', input: 'margin', body: { marginPct: 45 }, access: 'owner only' },
  // stock:adjust
  { name: 'updateProduct', input: 'stock', body: { onHandMilli: 9_000 }, access: 'signed in' },
  // payroll:pay
  {
    name: 'payEmployee',
    input: 'salary',
    body: { kind: 'salary', amountPaise: 50_000, mode: 'cash' },
    access: 'owner only',
  },
  {
    name: 'payEmployee',
    input: 'bonus',
    body: { kind: 'bonus', amountPaise: 50_000, mode: 'cash' },
    access: 'owner only',
  },
];

let endpoints: Endpoints;

beforeAll(async () => {
  endpoints = await openEndpoints();
});

afterAll(async () => {
  await endpoints.close();
});

async function check(
  name: EndpointName,
  access: Access,
  request: (s: Scenario) => EndpointRequest = REQUESTS[name],
): Promise<void> {
  for (const role of ROLES) {
    const res = await endpoints.call(role, name, request(endpoints.scenario));
    if (LET_IN[access].includes(role)) {
      expect(res.statusCode, `${role}: ${res.body}`).toBe(successOf(name));
      continue;
    }
    expect(res.statusCode, `${role}: ${res.body}`).toBe(role === 'none' ? 401 : 403);
    expect(ErrorEnvelope.parse(res.json()).error.code, role).toBe(
      role === 'none' ? 'UNAUTHENTICATED' : 'FORBIDDEN',
    );
  }
}

describe('who may call each endpoint (04 §C.0.4, §F.3 I5)', () => {
  it.each(ENDPOINT_NAMES.map((name) => ({ name, access: ACCESS[name] })))(
    '$name: $access',
    async ({ name, access }) => {
      await check(name, access);
    },
  );

  it.each(BY_INPUT)('$name with $input: $access', async ({ name, body, access }) => {
    await check(name, access, (s) => ({ ...REQUESTS[name](s), body }));
  });
});
