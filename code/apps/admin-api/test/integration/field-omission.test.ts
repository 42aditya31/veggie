// 04 §F.3 I4, §E.5: what the Manager never gets. Each endpoint is called by the owner and by the
// Manager on the same rows; the keys only the owner gets must be exactly the ones listed here
// (absent for the Manager, not null), so a leak and an over-hidden field both fail.
import { AttentionResponse, EmployeeDetail } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  ENDPOINT_NAMES,
  type EndpointName,
  type EndpointRequest,
  type Endpoints,
  openEndpoints,
  REQUESTS,
  type Scenario,
  successOf,
} from '../helpers/endpoints';

const PRODUCT = ['costPaise', 'earnPerUnitPaise', 'marginPct'];
const SALARY_CARD = ['duePaise', 'grossPaise', 'leftPaise', 'paidPaise', 'recoveryPaise'];
const under = (prefix: string, keys: readonly string[]) => keys.map((key) => `${prefix}${key}`);

/** The ‡ fields of 04 §E.5, per endpoint the Manager may call. Every other endpoint hides none. */
const OWNER_ONLY_KEYS: Partial<Record<EndpointName, readonly string[]>> = {
  listProducts: under('items[].', PRODUCT),
  getProduct: PRODUCT,
  updateProduct: PRODUCT,
  listPrices: under('items[].', ['costPaise', 'marginPct']),
  previewDailyCosts: under('items[].', ['newCostPaise', 'oldCostPaise']),
  saveDailyCosts: ['saved[].costPaise'],
  // Wastage cost too (review F-15): cost ÷ quantity would give the hidden unit cost.
  getStockOverview: ['kpis.stockValueAtCostPaise', 'kpis.wastageToday.costPaise'],
  listWastage: ['items[].costPaise', 'summary.totalCostPaise'],
  getWastageReport: [
    'days[].costPaise',
    'products[].costPaise',
    'totals.costPaise',
    'totals.pctOfSales',
  ],
  getDashboardSummary: [
    'estGrossProfit',
    'estGrossProfit.gpPct',
    'estGrossProfit.valuePaise',
    'strip.salaryStillToPayPaise',
    'strip.stockValueAtCostPaise',
    // The same figure as the stock page's wastage cost (review F-15).
    'strip.wastageTodayPaise',
  ],
  recordWastage: ['costPaise'],
  listEmployees: [
    'items[].monthlySalaryPaise',
    'items[].pay.leftPaise',
    'summary.monthlyPayrollPaise',
    'summary.stillToPayPaise',
  ],
  getEmployee: [
    'details.salaryAccountMasked',
    'monthlySalaryPaise',
    'pay.leftPaise',
    'payments[].amountPaise',
    ...under('salaryCard.', SALARY_CARD),
    'stats.advanceBalancePaise',
    'stats.advanceEmiPaise',
    'stats.salaryPaidThisYearPaise',
  ],
  payEmployee: ['payments[].amountPaise', ...under('salaryCard.', SALARY_CARD)],
  listAdvanceEmployeeOptions: ['items[].monthlySalaryPaise'],
};

/** Not JSON, or about the caller; owner-only endpoints answer the Manager with 403 (I5). */
const NOT_COMPARED: ReadonlySet<EndpointName> = new Set<EndpointName>([
  'login',
  'logout',
  'me',
  'recoverOwnerPin',
  'getDashboardAttention', // a whole row is left out: checked below
  'createProduct',
  'archiveProduct',
  'updateMargins',
  'reopenDayClose',
  'addEmployee',
  'updateEmployee',
  'setAdvanceEmi',
  'openPayPeriod',
  'exportExpensesCsv',
  'deleteExpense',
  'getExpensePhoto',
  'getProductPhoto',
  'updateExpenseBudgets',
  'getPermissionMatrix',
  'getStaffOverview',
  'createManagerLogin',
  'resetManagerPin',
  'deactivateManager',
  'updateSettings',
  'changeOwnerApprovalPin',
  'streamEvents',
]);

/** Every key of a JSON body as a path; the items of a list share one: `items[].costPaise`. */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => keyPaths(item, `${prefix}[]`));
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    return [path, ...keyPaths(inner, path)];
  });
}
const onlyIn = (a: unknown, b: unknown): string[] => {
  const theirs = new Set(keyPaths(b));
  return [...new Set(keyPaths(a))].filter((path) => !theirs.has(path)).sort();
};

let endpoints: Endpoints;

beforeAll(async () => {
  endpoints = await openEndpoints();
});

afterAll(async () => {
  await endpoints.close();
});

/** The same request as each role, on the same rows. */
async function both(
  name: EndpointName,
  request: (s: Scenario) => EndpointRequest = REQUESTS[name],
) {
  const owner = await endpoints.call('owner', name, request(endpoints.scenario));
  const manager = await endpoints.call('manager', name, request(endpoints.scenario));
  expect(manager.statusCode, manager.body).toBe(owner.statusCode);
  return { owner, manager };
}

describe('fields only the owner gets (04 §E.5, §F.3 I4)', () => {
  it.each(ENDPOINT_NAMES.filter((name) => !NOT_COMPARED.has(name)))('%s', async (name) => {
    const { owner, manager } = await both(name);

    expect(owner.statusCode, owner.body).toBe(successOf(name));
    const hidden = OWNER_ONLY_KEYS[name] ?? [];
    expect(onlyIn(owner.json(), manager.json())).toEqual([...hidden].sort());
    expect(onlyIn(manager.json(), owner.json())).toEqual([]);
    // No amount slips through a sentence either ("… · ₹19,500 balance").
    if (hidden.length > 0) expect(manager.body).not.toMatch(/₹\s?\d/);
  });

  it('getDashboardAttention leaves out the salary row', async () => {
    const { owner, manager } = await both('getDashboardAttention');
    const kinds = (body: unknown) => AttentionResponse.parse(body).items.map((item) => item.kind);

    expect(kinds(owner.json())).toContain('salary_still_to_pay');
    expect(kinds(manager.json())).toEqual(
      kinds(owner.json()).filter((kind) => kind !== 'salary_still_to_pay'),
    );
  });

  it('updateProduct shows the Manager no cost when the product changed meanwhile (412)', async () => {
    const { owner, manager } = await both('updateProduct', (s) => ({
      ...REQUESTS.updateProduct(s),
      version: s.tracked.version - 1,
    }));

    expect(owner.statusCode).toBe(412);
    expect(onlyIn(owner.json(), manager.json())).toEqual(
      under('error.details.current.', PRODUCT).sort(),
    );
  });

  it('payment notes keep their words but not their amounts', async () => {
    const notes = (body: unknown) => EmployeeDetail.parse(body).payments.map((p) => p.note);
    const { owner, manager } = await both('getEmployee');

    expect(notes(owner.json())).toEqual([
      'Part payment · ₹14,006 balance',
      'Advance balance ₹802',
      '',
    ]);
    expect(notes(manager.json())).toEqual([
      'Part payment · ₹ •••• balance',
      'Advance balance ₹ ••••',
      '',
    ]);
  });

  it.each(['payEmployee', 'payAdvance'] as const)(
    '%s: the advance limit is named to the owner only',
    async (name) => {
      const { owner, manager } = await both(name, (s) => {
        const request = REQUESTS[name](s);
        return { ...request, body: { ...request.body, amountPaise: 1_777_200 } };
      });
      const message = (body: unknown) => ErrorEnvelope.parse(body).error;

      expect(message(owner.json())).toMatchObject({
        code: 'ADVANCE_EXCEEDS_SALARY',
        message: 'An advance can’t be more than one month’s salary (₹17,771).',
      });
      expect(message(manager.json())).toMatchObject({
        code: 'ADVANCE_EXCEEDS_SALARY',
        message: 'An advance can’t be more than one month’s salary.',
      });
    },
  );
});
