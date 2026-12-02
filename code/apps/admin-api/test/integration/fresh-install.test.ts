// What a new shop starts with: the database as the migrations and the required seed leave it, and
// the owner. They must be able to add a product and an expense and pay a salary (04 §D.7).
import { randomUUID } from 'node:crypto';

import {
  AddEmployeeResponse,
  CategoriesResponse,
  ExpenseBudgetsResponse,
  ExpenseCategoriesResponse,
  ExpensesOverviewResponse,
  ExpensesResponse,
  ProductDto,
} from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp } from '../helpers/build-test-app';
import { createAdminUser, currentPayMonth, nextMobile } from '../helpers/factories';
import { fixedClock } from '../helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../helpers/login';
import { openScratchDb, type ScratchDb } from '../helpers/scratch-db';

const BASE = '/api/admin/v1';

let scratch: ScratchDb;
let app: FastifyInstance;
let cookie: string;
let today: string;

beforeAll(async () => {
  scratch = await openScratchDb();
  const { month } = await currentPayMonth(scratch.db);
  today = `${month.slice(0, 8)}17`;
  app = await buildTestApp({ db: scratch.db, clock: fixedClock(`${today}T06:00:00.000Z`) });
  cookie = await loginCookie(app, (await createAdminUser(scratch.db, { role: 'owner' })).mobile);
}, 60_000);

afterAll(async () => {
  await app.close();
  await scratch.drop();
});

const get = async (url: string) => {
  const res = await app.inject({ url: `${BASE}${url}`, headers: { cookie } });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<unknown>();
};
const post = async (url: string, payload: object) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie, 'idempotency-key': randomUUID() },
    payload,
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json<unknown>();
};
const productCategories = async () => CategoriesResponse.parse(await get('/categories')).items;
const expenseCategories = async () =>
  ExpenseCategoriesResponse.parse(await get('/expense-categories')).items;
const idOf = (items: readonly { id: number; name: string }[], name: string): number => {
  const found = items.find((item) => item.name === name);
  if (!found) throw new Error(`no category ${name}`);
  return found.id;
};

describe('a new shop', () => {
  it('has the seven product categories in the design’s order, each with an icon', async () => {
    const categories = await productCategories();

    expect(categories.map((c) => c.name)).toEqual([
      'Vegetables',
      'Leafy',
      'Fruits',
      'Dairy',
      'Staples',
      'Oil & Ghee',
      'Snacks',
    ]);
    for (const category of categories) expect(category.icon).toMatch(/^[a-z]+$/);
  });

  it('has the ten expense categories with their groups, each with its own colour', async () => {
    const categories = await expenseCategories();

    expect(categories.map((c) => [c.name, c.groupName, c.isPayroll, c.isRecoverable])).toEqual([
      ['Mandi & suppliers', 'Stock purchases', false, false],
      ['Salaries & wages', 'Staff', true, false],
      ['Staff advances', 'Staff', true, true],
      ['Rent', 'Rent & utilities', false, false],
      ['Electricity & water', 'Rent & utilities', false, false],
      ['Transport & fuel', 'Running costs', false, false],
      ['Packaging & bags', 'Running costs', false, false],
      ['Repairs & maintenance', 'Running costs', false, false],
      ['Phone & internet', 'Running costs', false, false],
      ['Tea, snacks & misc', 'Running costs', false, false],
    ]);
    const colours = categories.map((c) => c.color);
    for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(colours).size).toBe(10);
  });

  it('has the default monthly budgets; 0 means none, as for staff advances', async () => {
    const categories = await expenseCategories();
    const { items } = ExpenseBudgetsResponse.parse(await get('/expense-budgets'));
    const rupees = new Map(items.map((b) => [b.categoryId, b.monthlyBudgetPaise / 100]));

    expect(categories.map((c) => [c.name, rupees.get(c.id)])).toEqual([
      ['Mandi & suppliers', 90_000],
      ['Salaries & wages', 86_000],
      ['Staff advances', 0],
      ['Rent', 35_000],
      ['Electricity & water', 7_000],
      ['Transport & fuel', 5_000],
      ['Packaging & bags', 2_500],
      ['Repairs & maintenance', 3_000],
      ['Phone & internet', 1_500],
      ['Tea, snacks & misc', 1_500],
    ]);
  });

  it('lets the owner add a product and an expense, and pay a salary', async () => {
    const product = ProductDto.parse(
      await post('/products', {
        name: 'Tomato',
        costPaise: 2_800,
        marginPct: 40,
        categoryId: idOf(await productCategories(), 'Vegetables'),
        unit: 'kg',
        trackStock: true,
      }),
    );
    expect(product.pricePaise).toBe(3_900);

    await post('/expenses', {
      payee: 'Shop rent',
      amountPaise: 3_500_000,
      date: today,
      status: 'paid',
      categoryId: idOf(await expenseCategories(), 'Rent'),
      mode: 'bank',
    });
    const { employee } = AddEmployeeResponse.parse(
      await post('/employees', {
        name: 'Pooja Patil',
        mobile: nextMobile(),
        monthlySalaryPaise: 1_300_000,
        joinedOn: today,
        designation: 'cashier',
        createPosLogin: false,
      }),
    );
    await post(`/employees/${employee.code}/payments`, {
      kind: 'salary',
      amountPaise: 1_300_000,
      mode: 'cash',
    });

    const book = ExpensesResponse.parse(await get('/expenses'));
    expect(book.items.map((row) => row.source).sort()).toEqual(['manual', 'payroll']);
    const overview = ExpensesOverviewResponse.parse(await get('/expenses/overview'));
    expect(overview.kpis.spentPaise).toBe(4_800_000);
    expect(overview.budget.rows).toHaveLength(10);
  });
});
