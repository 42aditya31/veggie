import { randomUUID } from 'node:crypto';

import { type AttentionItem, AttentionResponse } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createDayClose,
  createEmployee,
  createExpense,
  createProduct,
  expenseCategories,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

/** A Wednesday: its week ends on Sunday 6 December 2026. */
const TODAY = '2026-12-02';

let tdb: TestDb;
let app: FastifyInstance;
let owner: { id: number; mobile: string };
let ownerCookie: string;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY}T06:00:00.000Z`) });
  owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

async function attention(cookie = ownerCookie): Promise<AttentionItem[]> {
  const res = await app.inject({
    method: 'GET',
    url: '/api/admin/v1/dashboard/attention',
    headers: { cookie },
  });
  return AttentionResponse.parse(res.json()).items;
}
function find<K extends AttentionItem['kind']>(items: AttentionItem[], kind: K) {
  return items.find((item): item is Extract<AttentionItem, { kind: K }> => item.kind === kind);
}

describe('GET /dashboard/attention (04 #5)', () => {
  it('lists products without a cost today, low stock and mismatches, in the design’s order', async () => {
    const cats = await productCategories(tdb.db);
    const tag = `t${randomUUID().slice(0, 6)}`;
    const before = await attention();
    const low = await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Ginger ${tag}`,
      onHandMilli: 2_000,
    });
    await createProduct(tdb.db, { categoryId: cats.vegetables, onHandMilli: 5_000 });
    await createProduct(tdb.db, { categoryId: cats.vegetables, onHandMilli: 0 });
    await createProduct(tdb.db, {
      categoryId: cats.vegetables,
      name: `Chilli ${tag}`,
      onHandMilli: -1_000,
      mismatch: true,
    });

    const after = await attention();

    const costs = (items: AttentionItem[]) => find(items, 'costs_not_entered')?.count ?? 0;
    expect(costs(after) - costs(before)).toBe(4);
    expect(find(after, 'stock_mismatches')?.productNames).toContain(`Chilli ${tag}`);
    expect(find(after, 'running_low')?.items).toContainEqual({
      productId: low.id,
      name: `Ginger ${tag}`,
      unit: 'kg',
      onHandMilli: 2_000,
    });
    expect(find(after, 'running_low')?.items.map((i) => i.name)).not.toContain(`Chilli ${tag}`);
    const order = after.map((item) => item.kind);
    const design: AttentionItem['kind'][] = [
      'costs_not_entered',
      'bills_due_this_week',
      'salary_still_to_pay',
      'stock_mismatches',
      'running_low',
      'day_not_closed',
    ];
    expect(order).toEqual(design.filter((kind) => order.includes(kind)));
  });

  it('counts bills due by Sunday, overdue ones included', async () => {
    const cats = await expenseCategories(tdb.db);
    const before = find(await attention(), 'bills_due_this_week');
    const bill = (dueOn: string, payee: string) =>
      createExpense(tdb.db, {
        categoryId: cats.mandi,
        enteredByUserId: owner.id,
        date: '2026-11-20',
        dueOn,
        status: 'unpaid',
        payee,
        amountPaise: 100_000,
      });
    const tag = `t${randomUUID().slice(0, 6)}`;
    await bill('2026-11-28', `Overdue ${tag}`);
    await bill('2026-12-06', `Sunday ${tag}`);
    await bill('2026-12-07', `Next week ${tag}`);

    const after = find(await attention(), 'bills_due_this_week');

    expect((after?.count ?? 0) - (before?.count ?? 0)).toBe(2);
    expect((after?.amountPaise ?? 0) - (before?.amountPaise ?? 0)).toBe(200_000);
    expect(after?.payees).toEqual(expect.arrayContaining([`Overdue ${tag}`, `Sunday ${tag}`]));
    expect(after?.payees).not.toContain(`Next week ${tag}`);
  });

  it('shows the owner the salary left to pay, never the Manager', async () => {
    const before = find(await attention(), 'salary_still_to_pay');
    await createEmployee(tdb.db, { salaryPaise: 1_200_000 });

    const after = find(await attention(), 'salary_still_to_pay');

    expect((after?.amountPaise ?? 0) - (before?.amountPaise ?? 0)).toBe(1_200_000);
    const manager = await createAdminUser(tdb.db);
    const asManager = await attention(await loginCookie(app, manager.mobile));
    expect(find(asManager, 'salary_still_to_pay')).toBeUndefined();
  });

  it('asks for the day to be closed until it is', async () => {
    expect(find(await attention(), 'day_not_closed')).toEqual({
      kind: 'day_not_closed',
      businessDate: TODAY,
    });

    await createDayClose(tdb.db, { businessDate: TODAY, approvedByUserId: owner.id });
    expect(find(await attention(), 'day_not_closed')).toBeUndefined();
  });

  it('needs a signed-in user', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/admin/v1/dashboard/attention' });
    expect(res.statusCode).toBe(401);
  });
});
