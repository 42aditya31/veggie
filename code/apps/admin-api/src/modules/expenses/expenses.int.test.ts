import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  ExpenseBudgetsResponse,
  ExpenseCategoriesResponse,
  ExpenseDetail,
  ExpensesOverviewResponse,
  ExpensesResponse,
  SavedExpense,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import { formatDate, formatPayMonth } from '@vp/domain';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { latestEventSeq } from '../../../test/helpers/audit';
import { buildTestApp, testEnvSource } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createEmployee,
  createExpense,
  createFile,
  createStaffPayment,
  currentPayMonth,
  expenseCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const BASE = '/api/admin/v1';
const OWNER_PIN = '482913';
const PAYROLL_COPY = 'Salaries and advances come in automatically from Employees & salary.';

let tdb: TestDb;
let eventStart = 0;
let app: FastifyInstance;
let owner: { id: number; mobile: string };
let ownerCookie: string;
let cats: Awaited<ReturnType<typeof expenseCategories>>;
let period: { month: string; due_on: string };
const dayOfPeriod = (day: number) => `${period.month.slice(0, 8)}${String(day).padStart(2, '0')}`;
/** Today is the 17th of the pay month, as in the design's "vs Oct 1–17". */
const TODAY = () => dayOfPeriod(17);

beforeEach(async () => {
  tdb = await openTestDb();
  eventStart = await latestEventSeq(tdb.db);
  period = await currentPayMonth(tdb.db);
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY()}T06:00:00.000Z`) });
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OWNER_PIN });
  ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
  cats = await expenseCategories(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

interface SendOptions {
  cookie?: string;
  key?: string | null;
  ifMatch?: number;
  on?: FastifyInstance;
}
const send = (
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
  options: SendOptions = {},
) =>
  (options.on ?? app).inject({
    method,
    url: `${BASE}${url}`,
    headers: {
      ...CLIENT_HEADERS,
      cookie: options.cookie ?? ownerCookie,
      ...(options.key === null ? {} : { 'idempotency-key': options.key ?? randomUUID() }),
      ...(options.ifMatch === undefined ? {} : { 'if-match': `"${String(options.ifMatch)}"` }),
    },
    ...(payload === undefined ? {} : { payload }),
  });
const get = (url: string, cookie = ownerCookie, on: FastifyInstance = app) =>
  on.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
/** A word no other row contains, to find this test's rows with `q`. */
const uniqueTag = () => `t${randomUUID().slice(0, 8)}`;
const events = (entityId: string) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['text', 'payload'])
    .where('seq', '>', eventStart)
    .where('type', '=', 'expense.changed')
    .where('entity_id', '=', entityId)
    .orderBy('seq')
    .execute();
const audits = (entityId: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['action', 'before'])
    .where('entity_type', 'like', 'expense%')
    .where('entity_id', '=', entityId)
    .orderBy('id')
    .execute();
const versionOf = (row: { updated_at: Date }) => row.updated_at.getTime();

describe('categories and budgets (04 #54, #66, #67)', () => {
  it('lists the categories in the design’s order, payroll ones flagged', async () => {
    const body = ExpenseCategoriesResponse.parse((await get('/expense-categories')).json());

    expect(body.items.find((c) => c.id === cats.advances)).toMatchObject({
      name: 'Staff advances',
      groupName: 'Staff',
      isPayroll: true,
      isRecoverable: true,
    });
    expect(body.items.find((c) => c.id === cats.mandi)).toMatchObject({ isPayroll: false });
    const order = body.items.map((c) => c.sortOrder);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('keeps one budget per category, which only the owner saves', async () => {
    const res = await send('PUT', '/expense-budgets', {
      items: [
        { categoryId: cats.tea, monthlyBudgetPaise: 165_000 },
        { categoryId: cats.rent, monthlyBudgetPaise: 3_600_000 },
      ],
    });

    expect(res.statusCode).toBe(200);
    const body = ExpenseBudgetsResponse.parse(res.json());
    const budgetOf = (id: number) => body.items.find((i) => i.categoryId === id);
    expect(budgetOf(cats.tea)?.monthlyBudgetPaise).toBe(165_000);
    expect(budgetOf(cats.rent)?.monthlyBudgetPaise).toBe(3_600_000);
    expect(ExpenseBudgetsResponse.parse((await get('/expense-budgets')).json())).toEqual(body);
    expect(await events('budgets')).toEqual([
      { text: 'Expense budgets updated', payload: { expenseCode: null, change: 'budgets' } },
    ]);

    await send('PUT', '/expense-budgets', {
      items: [{ categoryId: cats.tea, monthlyBudgetPaise: 165_000 }],
    });
    expect(await events('budgets')).toHaveLength(1); // nothing changed
    const advances = await send('PUT', '/expense-budgets', {
      items: [{ categoryId: cats.advances, monthlyBudgetPaise: 100 }],
    });
    expect(errorOf(advances).message).toBe(
      'Staff advances are recovered from salary and have no budget.',
    );
    const asManager = await send(
      'PUT',
      '/expense-budgets',
      { items: [] },
      { cookie: await managerCookie() },
    );
    expect(asManager.statusCode).toBe(403);
  });
});

describe('POST /expenses (04 #60)', () => {
  const paidBody = () => ({
    payee: 'Vashi APMC · vegetables',
    amountPaise: 1_250_000,
    date: dayOfPeriod(16),
    status: 'paid',
    categoryId: cats.mandi,
    mode: 'cash',
    reference: ' SLIP-77 ',
  });

  it('saves a paid expense with an EXP code, its location, version, event and audit', async () => {
    const res = await send('POST', '/expenses', paidBody());

    expect(res.statusCode).toBe(201);
    const body = SavedExpense.parse(res.json());
    expect(body.code).toMatch(/^EXP-\d{4}$/);
    expect(body).toMatchObject({
      source: 'manual',
      date: dayOfPeriod(16),
      status: 'paid',
      dueOn: null,
      reference: 'SLIP-77',
      enteredBy: { id: owner.id, name: 'Anil Shah' },
    });
    expect(res.headers.location).toBe(`${BASE}/expenses/${body.code}`);
    expect(res.headers.etag).toBe(`"${String(body.version)}"`);
    expect(await events(body.code)).toEqual([
      {
        text: 'Expense ₹12,500 · Mandi & suppliers',
        payload: { expenseCode: body.code, change: 'created' },
      },
    ]);
    expect((await audits(body.code)).map((a) => a.action)).toEqual(['expense.create']);
  });

  it('saves a bill to pay later, overdue once its due date has passed', async () => {
    const body = SavedExpense.parse(
      (
        await send('POST', '/expenses', {
          payee: 'Shree Dairy · 15-day credit',
          amountPaise: 980_000,
          date: dayOfPeriod(1),
          dueOn: dayOfPeriod(16),
          status: 'unpaid',
          categoryId: cats.mandi,
          mode: 'upi',
        })
      ).json(),
    );

    expect(body).toMatchObject({ status: 'unpaid', dueOn: dayOfPeriod(16), overdue: true });
  });

  it('refuses payroll categories, unknown ones and a due date before the bill date', async () => {
    const payroll = await send('POST', '/expenses', { ...paidBody(), categoryId: cats.salaries });
    expect(payroll.statusCode).toBe(400);
    expect(errorOf(payroll)).toMatchObject({
      message: PAYROLL_COPY,
      details: { fieldErrors: { categoryId: PAYROLL_COPY } },
    });
    const unknown = await send('POST', '/expenses', { ...paidBody(), categoryId: 999 });
    expect(errorOf(unknown).message).toBe('Pick a category.');
    const early = await send('POST', '/expenses', {
      ...paidBody(),
      status: 'unpaid',
      dueOn: dayOfPeriod(15),
    });
    expect(errorOf(early).message).toBe('The due date can’t be before the bill date.');
  });

  it('blocks a likely duplicate unless the client confirms it', async () => {
    const first = SavedExpense.parse((await send('POST', '/expenses', paidBody())).json());

    const again = await send('POST', '/expenses', {
      ...paidBody(),
      payee: 'VASHI APMC · VEGETABLES',
    });

    expect(again.statusCode).toBe(409);
    expect(errorOf(again)).toMatchObject({
      code: 'POSSIBLE_DUPLICATE_EXPENSE',
      message: `This looks like ${first.code}, already saved with the same amount and date.`,
      details: { duplicateOf: first.code },
    });
    const confirmed = await send('POST', '/expenses', { ...paidBody(), confirmDuplicate: true });
    expect(confirmed.statusCode).toBe(201);
  });

  it('blocks an edit that makes it a duplicate, but not saving an expense as it is', async () => {
    const first = SavedExpense.parse((await send('POST', '/expenses', paidBody())).json());
    const other = SavedExpense.parse(
      (await send('POST', '/expenses', { ...paidBody(), amountPaise: 1_300_000 })).json(),
    );
    const edit = (expense: SavedExpense, body: object) =>
      send('PATCH', `/expenses/${expense.code}`, body, { ifMatch: expense.version });

    const duplicate = await edit(other, { amountPaise: 1_250_000 });
    expect(duplicate.statusCode).toBe(409);
    expect(errorOf(duplicate)).toMatchObject({
      code: 'POSSIBLE_DUPLICATE_EXPENSE',
      details: { duplicateOf: first.code },
    });
    const itself = await edit(first, { amountPaise: 1_250_000, note: 'Checked' });
    expect(itself.statusCode, itself.body).toBe(200);
  });

  it('attaches only a photo the user uploaded', async () => {
    const manager = await createAdminUser(tdb.db);
    const theirs = await createFile(tdb.db, { createdByUserId: manager.id });
    const mine = await createFile(tdb.db, { createdByUserId: owner.id });

    for (const photoFileId of [theirs.id, randomUUID()]) {
      const refused = await send('POST', '/expenses', { ...paidBody(), photoFileId });
      expect(errorOf(refused).message).toBe('Pick the photo again.');
    }
    const body = SavedExpense.parse(
      (await send('POST', '/expenses', { ...paidBody(), photoFileId: mine.id })).json(),
    );
    expect(body).toMatchObject({ hasPhoto: true, photoFileId: mine.id });
  });

  it('saves once per Idempotency-Key; the Manager may add expenses too', async () => {
    const key = randomUUID();
    const cookie = await managerCookie();
    const first = await send('POST', '/expenses', paidBody(), { key, cookie });
    const replay = await send('POST', '/expenses', paidBody(), { key, cookie });

    expect(first.statusCode).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.json()).toEqual(first.json());
    expect(SavedExpense.parse(first.json()).enteredBy?.name).toBe('Sunita Rao');
  });
});

describe('the expense book (04 #56–#59)', () => {
  /** A paid mandi slip, a rent bill to pay, a salary payment and last month's slip. */
  async function seedBook(tag: string) {
    const slip = await createExpense(tdb.db, {
      categoryId: cats.mandi,
      enteredByUserId: owner.id,
      date: dayOfPeriod(3),
      payee: `Vashi APMC ${tag}`,
      amountPaise: 1_250_050,
      reference: `SLIP-${tag.toUpperCase()}`,
    });
    const bill = await createExpense(tdb.db, {
      categoryId: cats.rent,
      enteredByUserId: owner.id,
      date: dayOfPeriod(5),
      dueOn: dayOfPeriod(10),
      status: 'unpaid',
      payee: `=Landlord ${tag}`,
      amountPaise: 3_500_000,
    });
    const employee = await createEmployee(tdb.db, { name: `Pooja ${tag}` });
    const payment = (kind: 'salary' | 'recovery') =>
      createStaffPayment(tdb.db, {
        employeeId: employee.id,
        kind,
        amountPaise: kind === 'salary' ? 800_000 : 100_000,
        payMonth: period.month,
        paidOn: dayOfPeriod(7),
        createdByUserId: owner.id,
      });
    const salary = await payment('salary');
    await payment('recovery');
    const previousMonth = new Date(`${period.month}T00:00:00Z`);
    previousMonth.setUTCMonth(previousMonth.getUTCMonth() - 1);
    const old = await createExpense(tdb.db, {
      categoryId: cats.tea,
      enteredByUserId: owner.id,
      date: previousMonth.toISOString().slice(0, 10),
      payee: `Old ${tag}`,
    });
    return { slip, bill, salary, old, employee, previous: previousMonth.toISOString().slice(0, 7) };
  }

  it('lists manual and payroll entries newest first, with filters and a summary', async () => {
    const tag = uniqueTag();
    const { slip, bill, salary, old, employee, previous } = await seedBook(tag);

    const list = async (query: string) =>
      ExpensesResponse.parse((await get(`/expenses?q=${tag}${query}`)).json());
    const body = await list('');

    expect(body.items.map((i) => i.code)).toEqual([salary.code, bill.code, slip.code]);
    expect(body.items[0]).toMatchObject({
      source: 'payroll',
      payee: `Pooja ${tag} · ${formatPayMonth(period.month)} salary`,
      categoryId: cats.salaries,
      enteredBy: null,
      employeeCode: employee.code,
    });
    expect(body.items[1]).toMatchObject({ status: 'unpaid', overdue: true });
    expect(body.items[2]?.enteredBy).toEqual({ id: owner.id, name: 'Anil Shah' });
    expect(body.summary).toEqual({ count: 3, paidPaise: 2_050_050, unpaidPaise: 3_500_000 });
    expect((await list('&status=unpaid')).items.map((i) => i.code)).toEqual([bill.code]);
    expect((await list(`&categoryId=${String(cats.mandi)}`)).items).toHaveLength(1);
    expect((await list('&month=all')).items.map((i) => i.code)).toContain(old.code);
    expect((await list(`&month=${previous}`)).items.map((i) => i.code)).toEqual([old.code]);
    const byReference = ExpensesResponse.parse((await get(`/expenses?q=slip-${tag}`)).json());
    expect(byReference.items.map((i) => i.code)).toEqual([slip.code]);
  });

  it('pages with a cursor and refuses one it did not issue', async () => {
    const tag = uniqueTag();
    const { slip, bill, salary } = await seedBook(tag);

    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = ExpensesResponse.parse(
        (await get(`/expenses?q=${tag}&limit=1${cursor ? `&cursor=${cursor}` : ''}`)).json(),
      );
      seen.push(...page.items.map((i) => i.code));
      cursor = page.nextCursor;
    }

    expect(seen).toEqual([salary.code, bill.code, slip.code]);
    expect((await get('/expenses?cursor=nope')).statusCode).toBe(400);
  });

  it('exports the filtered rows as the design’s CSV', async () => {
    const tag = uniqueTag();
    const { slip, bill, salary } = await seedBook(tag);

    const res = await get(`/expenses/export.csv?q=${tag}`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="veggie-point-expenses-${period.month.slice(0, 7)}.csv"`,
    );
    expect(res.headers['x-total-count']).toBe('3');
    expect(res.body.split('\r\n')).toEqual([
      '﻿Date,Entry,Paid to,Category,Mode,Reference,Note,Amount,Status,Due date,Entered by,Bill photo',
      `${formatDate(dayOfPeriod(7))},${salary.code},Pooja ${tag} · ${formatPayMonth(period.month)} salary,Salaries & wages,Cash,,,8000,Paid,,Payroll,No`,
      `${formatDate(dayOfPeriod(5))},${bill.code},'=Landlord ${tag},Rent,Cash,,,35000,To pay,${formatDate(dayOfPeriod(10))},Anil Shah,No`,
      `${formatDate(dayOfPeriod(3))},${slip.code},Vashi APMC ${tag},Mandi & suppliers,Cash,SLIP-${tag.toUpperCase()},,12500.50,Paid,,Anil Shah,No`,
      '',
    ]);
    const all = await get(`/expenses/export.csv?month=all&q=${tag}`);
    expect(all.headers['content-disposition']).toBe(
      'attachment; filename="veggie-point-expenses-all.csv"',
    );
  });

  it('exports more rows than one read holds, each once, newest first', async () => {
    const tag = uniqueTag();
    const total = 2_500; // three reads of at most 1 000 rows
    await sql`
      insert into finance.expenses (code, expense_date, category_id, payee, amount_paise, mode,
        status, paid_on, entered_by_user_id)
      select 'EXP-X' || lpad(n::text, 5, '0'), ${dayOfPeriod(1)}::date + (n % 5), ${cats.tea},
        ${tag}, 100, 'cash', 'paid', ${dayOfPeriod(1)}::date + (n % 5), ${owner.id}
      from generate_series(1, ${total}) n`.execute(tdb.db);

    const res = await get(`/expenses/export.csv?month=all&q=${tag}`);

    expect(res.headers['x-total-count']).toBe(String(total));
    const lines = res.body.trimEnd().split('\r\n').slice(1);
    const rows = lines.map((line) => {
      const [date = '', code = ''] = line.split(',');
      return `${date.slice(6)}-${date.slice(3, 5)}-${date.slice(0, 2)} ${code}`;
    });
    expect(new Set(rows).size).toBe(total);
    expect(rows).toEqual([...rows].sort().reverse());
  });

  it('answers the duplicate pre-check, never matching the expense being edited', async () => {
    const tag = uniqueTag();
    const { slip } = await seedBook(tag);
    const check = (query: string) =>
      get(
        `/expenses/duplicates?payee=${encodeURIComponent(`vashi apmc ${tag}`)}&amountPaise=1250050&date=${dayOfPeriod(3)}${query}`,
      );

    expect((await check('')).json()).toEqual({ duplicateOf: slip.code });
    expect((await check(`&excludeCode=${slip.code}`)).json()).toEqual({ duplicateOf: null });
  });

  it('returns the form data with its version; payroll rows are read-only', async () => {
    const { slip, salary } = await seedBook(uniqueTag());

    const manual = await get(`/expenses/${slip.code}`);
    expect(ExpenseDetail.parse(manual.json())).toMatchObject({
      expenseDate: dayOfPeriod(3),
      paidOn: dayOfPeriod(3),
      photo: null,
      version: versionOf(slip),
    });
    expect(manual.headers.etag).toBe(`"${String(versionOf(slip))}"`);
    const payroll = await get(`/expenses/${salary.code}`);
    expect(ExpenseDetail.parse(payroll.json())).toMatchObject({
      source: 'payroll',
      version: null,
    });
    expect(payroll.headers.etag).toBeUndefined();
    expect((await get('/expenses/EXP-9999')).statusCode).toBe(404);
  });
});

describe('changes (04 #61–#63)', () => {
  const teaSlip = () =>
    createExpense(tdb.db, {
      categoryId: cats.tea,
      enteredByUserId: owner.id,
      date: dayOfPeriod(3),
      payee: 'Tea stall',
      amountPaise: 5_000,
    });

  it('edits an expense under If-Match; an unchanged save writes nothing', async () => {
    const slip = await teaSlip();
    const version = versionOf(slip);

    const stale = await send(
      'PATCH',
      `/expenses/${slip.code}`,
      { amountPaise: 6_000 },
      {
        ifMatch: version - 1,
      },
    );
    expect(stale.statusCode).toBe(412);
    expect(errorOf(stale).details).toMatchObject({ current: { code: slip.code } });

    const res = await send(
      'PATCH',
      `/expenses/${slip.code}`,
      { amountPaise: 6_000, note: 'Two days' },
      { ifMatch: version },
    );
    expect(res.statusCode).toBe(200);
    expect(SavedExpense.parse(res.json())).toMatchObject({ amountPaise: 6_000, note: 'Two days' });
    expect(await events(slip.code)).toEqual([
      {
        text: `Expense ${slip.code} updated`,
        payload: { expenseCode: slip.code, change: 'updated' },
      },
    ]);
    await send('PATCH', `/expenses/${slip.code}`, { note: 'Two days' }, { ifMatch: version });
    expect(await events(slip.code)).toHaveLength(1);
  });

  it('applies the date rules when switching between paid and to pay', async () => {
    const slip = await teaSlip();
    const patch = (body: object) =>
      send('PATCH', `/expenses/${slip.code}`, body, { ifMatch: versionOf(slip) });
    const detail = async () => ExpenseDetail.parse((await get(`/expenses/${slip.code}`)).json());

    expect(errorOf(await patch({ status: 'unpaid' })).message).toBe('Pick the due date.');
    await patch({ status: 'unpaid', date: dayOfPeriod(4), dueOn: dayOfPeriod(20) });
    expect(await detail()).toMatchObject({
      status: 'unpaid',
      date: dayOfPeriod(4),
      expenseDate: dayOfPeriod(4),
      paidOn: null,
      dueOn: dayOfPeriod(20),
    });
    await patch({ status: 'paid' });
    expect(await detail()).toMatchObject({
      date: dayOfPeriod(4),
      paidOn: dayOfPeriod(4),
      dueOn: null,
    });
    await patch({ date: dayOfPeriod(6) });
    expect(await detail()).toMatchObject({ expenseDate: dayOfPeriod(6), paidOn: dayOfPeriod(6) });
  });

  it('marks a bill paid once, keeping its bill date', async () => {
    const bill = await createExpense(tdb.db, {
      categoryId: cats.mandi,
      enteredByUserId: owner.id,
      date: dayOfPeriod(1),
      dueOn: dayOfPeriod(10),
      status: 'unpaid',
      payee: 'Shree Dairy',
      amountPaise: 980_000,
    });
    const markPaid = (options: SendOptions = {}) =>
      send(
        'POST',
        `/expenses/${bill.code}/mark-paid`,
        { paidOn: TODAY(), mode: 'upi', reference: 'UPI-1' },
        { ifMatch: versionOf(bill), ...options },
      );

    expect(errorOf(await markPaid({ key: null })).message).toBe('Refresh and try again.');
    const res = await markPaid();

    expect(res.statusCode).toBe(200);
    expect(SavedExpense.parse(res.json())).toMatchObject({
      status: 'paid',
      date: TODAY(),
      dueOn: null,
      overdue: false,
      mode: 'upi',
      reference: 'UPI-1',
    });
    expect(ExpenseDetail.parse((await get(`/expenses/${bill.code}`)).json()).expenseDate).toBe(
      dayOfPeriod(1),
    );
    expect(await events(bill.code)).toMatchObject([{ payload: { change: 'paid' } }]);
    expect(errorOf(await markPaid())).toMatchObject({
      code: 'EXPENSE_ALREADY_PAID',
      message: 'This bill is already paid.',
    });
  });

  it('soft-deletes for the owner only; payroll rows stay read-only', async () => {
    const slip = await teaSlip();
    const remove = (code: string, cookie?: string) =>
      send('DELETE', `/expenses/${code}`, undefined, {
        ifMatch: versionOf(slip),
        ...(cookie === undefined ? {} : { cookie }),
      });

    expect((await remove(slip.code, await managerCookie())).statusCode).toBe(403);
    expect((await remove(slip.code)).statusCode).toBe(204);

    expect((await get(`/expenses/${slip.code}`)).statusCode).toBe(404);
    expect((await remove(slip.code)).statusCode).toBe(404);
    const row = await tdb.db
      .selectFrom('finance.expenses')
      .select(['deleted_at', 'deleted_by_user_id'])
      .where('code', '=', slip.code)
      .executeTakeFirstOrThrow();
    expect(row.deleted_by_user_id).toBe(owner.id);
    expect(await events(slip.code)).toMatchObject([{ text: `Expense ${slip.code} deleted` }]);
    expect(await audits(slip.code)).toMatchObject([
      { action: 'expense.delete', before: { code: slip.code, payee: 'Tea stall' } },
    ]);

    const employee = await createEmployee(tdb.db);
    const salary = await createStaffPayment(tdb.db, {
      employeeId: employee.id,
      kind: 'salary',
      amountPaise: 100_000,
      payMonth: period.month,
      paidOn: dayOfPeriod(2),
      createdByUserId: owner.id,
    });
    const payroll = await remove(salary.code);
    expect(errorOf(payroll)).toMatchObject({
      code: 'PAYROLL_ENTRY_READ_ONLY',
      message: PAYROLL_COPY,
    });
  });
});

describe('GET /expenses/overview (04 #55)', () => {
  it('adds up the month: KPIs, budgets, bills, advances, three months and recent entries', async () => {
    // A clock in May 2031 keeps this month clear of any other data: today is 17-05-2031.
    const later = await buildTestApp({ db: tdb.db, clock: fixedClock('2031-05-17T06:00:00.000Z') });
    try {
      const cookie = await loginCookie(later, owner.mobile, OWNER_PIN);
      const add = (categoryId: number, date: string, amountPaise: number, extra = {}) =>
        createExpense(tdb.db, {
          categoryId,
          enteredByUserId: owner.id,
          date,
          amountPaise,
          ...extra,
        });
      const mandi = await add(cats.mandi, '2031-05-10', 7_500_000);
      const repairs = await add(cats.repairs, '2031-05-12', 515_000);
      await add(cats.rent, '2031-04-05', 5_000_000);
      await add(cats.tea, '2031-04-25', 1_000_000); // after the 17th: not in "vs Apr 1–17"
      const bill = await add(cats.mandi, '2031-05-08', 980_000, {
        status: 'unpaid',
        dueOn: '2031-05-22',
      });
      const late = await add(cats.rent, '2031-05-01', 200_000, {
        status: 'unpaid',
        dueOn: '2031-05-15',
      });
      const { items: categories } = ExpenseCategoriesResponse.parse(
        (await get('/expense-categories', cookie, later)).json(),
      );
      const budgetOf = new Map([
        [cats.mandi, 9_000_000],
        [cats.repairs, 300_000],
      ]);
      const budgets = categories
        .filter((c) => !c.isRecoverable)
        .map((c) => ({ categoryId: c.id, monthlyBudgetPaise: budgetOf.get(c.id) ?? 0 }));
      expect(
        (await send('PUT', '/expense-budgets', { items: budgets }, { cookie, on: later }))
          .statusCode,
      ).toBe(200);

      const body = ExpensesOverviewResponse.parse(
        (await get('/expenses/overview', cookie, later)).json(),
      );

      expect(body.month).toBe('2031-05');
      expect(body.kpis).toMatchObject({
        spentPaise: 8_015_000,
        payments: 2,
        deltaPct: 60,
        stockPurchasesPaise: 7_500_000,
        stockPurchasesSharePct: 94,
      });
      expect(body.budget).toMatchObject({
        spentInBudgetedPaise: 8_015_000,
        totalBudgetPaise: 9_300_000,
        usedPct: 86,
      });
      expect(body.budget.rows.slice(0, 2)).toMatchObject([
        { categoryId: cats.mandi, spentPaise: 7_500_000, status: 'within', pct: 83 },
        { categoryId: cats.repairs, status: 'over', overPaise: 215_000 },
      ]);
      const rowOf = (id: number) => body.budget.rows.find((r) => r.categoryId === id);
      expect(rowOf(cats.advances)?.status).toBe('recovered_from_salary');
      expect(rowOf(cats.tea)?.status).toBe('no_budget');
      expect(body.billsToPay.filter((b) => [bill.code, late.code].includes(b.code))).toMatchObject([
        {
          code: late.code,
          categoryId: cats.rent,
          amountPaise: 200_000,
          dueOn: '2031-05-15',
          overdue: true,
        },
        {
          code: bill.code,
          categoryId: cats.mandi,
          amountPaise: 980_000,
          dueOn: '2031-05-22',
          overdue: false,
        },
      ]);
      expect(body.kpis.billsToPay.count).toBe(body.billsToPay.length);
      const zero = { stockPurchases: 0, staff: 0, rentUtilities: 0, runningCosts: 0 };
      expect(body.lastThreeMonths).toEqual([
        { month: '2031-03', totalPaise: 0, byGroup: zero },
        {
          month: '2031-04',
          totalPaise: 6_000_000,
          byGroup: { ...zero, rentUtilities: 5_000_000, runningCosts: 1_000_000 },
        },
        {
          month: '2031-05',
          totalPaise: 8_015_000,
          byGroup: { ...zero, stockPurchases: 7_500_000, runningCosts: 515_000 },
        },
      ]);
      expect(body.recent.slice(0, 2).map((r) => r.code)).toEqual([repairs.code, mandi.code]);
    } finally {
      await later.close();
    }
  });
});

describe('GET /expense-photos/{fileId} (04 #65, §E.10)', () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const written: string[] = [];

  afterEach(async () => {
    await Promise.all(written.splice(0).map((file) => rm(file, { force: true })));
  });

  /** A photo as an upload stores it: the bytes under FILES_DIR and their files row. */
  async function storedPhoto(createdByUserId: number) {
    const storageKey = `expense-photos/test/${randomUUID()}.jpg`;
    const full = path.resolve(testEnvSource.FILES_DIR, storageKey);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, JPEG);
    written.push(full);
    const sha256 = createHash('sha256').update(JPEG).digest();
    const row = await tdb.db
      .insertInto('platform.files')
      .values({
        storage_key: storageKey,
        mime_type: 'image/jpeg',
        size_bytes: JPEG.length,
        sha256,
        created_by_user_id: createdByUserId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id, etag: `"${sha256.toString('hex')}"` };
  }

  it('serves a photo to its uploader, and to everyone once an expense uses it', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);
    const photo = await storedPhoto(owner.id);

    const own = await get(`/expense-photos/${photo.id}`);
    expect(own.statusCode).toBe(200);
    expect(own.rawPayload).toEqual(JPEG);
    expect(own.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=3600',
      etag: photo.etag,
    });
    expect((await get(`/expense-photos/${photo.id}`, cookie)).statusCode).toBe(404);

    const expense = await createExpense(tdb.db, {
      categoryId: cats.mandi,
      enteredByUserId: owner.id,
      date: TODAY(),
      photoFileId: photo.id,
    });
    await send('DELETE', `/expenses/${expense.code}`, undefined, { ifMatch: versionOf(expense) });
    expect((await get(`/expense-photos/${photo.id}`, cookie)).statusCode).toBe(200);
    expect((await get(`/expense-photos/${randomUUID()}`)).statusCode).toBe(404);
  });

  it('answers 404 when the bytes are missing on disk', async () => {
    const file = await createFile(tdb.db, { createdByUserId: owner.id });

    expect((await get(`/expense-photos/${file.id}`)).statusCode).toBe(404);
  });
});

describe('POST /expense-photos (04 #64, §B.11)', () => {
  const filesDir = path.resolve(testEnvSource.FILES_DIR);
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100 * 1024, 7)]);
  const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(2_000, 3),
  ]);

  afterEach(async () => {
    const rows = await tdb.db
      .selectFrom('platform.files')
      .select('storage_key')
      .where('created_by_user_id', '=', owner.id)
      .execute();
    await Promise.all(rows.map((r) => rm(path.resolve(filesDir, r.storage_key), { force: true })));
  });

  /** A multipart form with one file, as the browser sends it. */
  function form(bytes: Buffer, field = 'photo', clientType = 'application/octet-stream') {
    const boundary = `vp-${randomUUID()}`;
    return {
      contentType: `multipart/form-data; boundary=${boundary}`,
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="bill"\r\n` +
            `Content-Type: ${clientType}\r\n\r\n`,
        ),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    };
  }
  const upload = (body: { contentType: string; payload: Buffer }) =>
    app.inject({
      method: 'POST',
      url: `${BASE}/expense-photos`,
      headers: { ...CLIENT_HEADERS, cookie: ownerCookie, 'content-type': body.contentType },
      payload: body.payload,
    });
  const tmpFiles = () =>
    readdir(path.join(filesDir, 'tmp')).catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
      throw error;
    });

  it('stores a JPEG or PNG known by its bytes, and serves it back', async () => {
    const jpeg = await upload(form(JPEG));

    expect(jpeg.statusCode).toBe(201);
    expect(jpeg.headers.location).toBe(
      `${BASE}/expense-photos/${jpeg.json<{ fileId: string }>().fileId}`,
    ); // review F-14
    const body = jpeg.json<{ fileId: string; mimeType: string; sizeBytes: number }>();
    expect(body).toMatchObject({ mimeType: 'image/jpeg', sizeBytes: JPEG.length });
    const row = await tdb.db
      .selectFrom('platform.files')
      .select(['storage_key', 'sha256', 'created_by_user_id'])
      .where('id', '=', body.fileId)
      .executeTakeFirstOrThrow();
    expect(row.storage_key).toBe(
      `expense-photos/${TODAY().slice(0, 4)}/${TODAY().slice(5, 7)}/${body.fileId}.jpg`,
    );
    expect(row.sha256.toString('hex')).toBe(createHash('sha256').update(JPEG).digest('hex'));
    expect(await readFile(path.resolve(filesDir, row.storage_key))).toEqual(JPEG);
    expect((await get(`/expense-photos/${body.fileId}`)).rawPayload).toEqual(JPEG);
    const expense = await send('POST', '/expenses', {
      payee: 'Bill with photo',
      amountPaise: 10_000,
      date: TODAY(),
      status: 'paid',
      categoryId: cats.mandi,
      mode: 'cash',
      photoFileId: body.fileId,
    });
    expect(expense.statusCode).toBe(201);

    const png = await upload(form(PNG, 'photo', 'image/jpeg'));
    expect(png.json()).toMatchObject({ mimeType: 'image/png', sizeBytes: PNG.length });
  });

  it('refuses anything else and leaves no file behind', async () => {
    const before = await tmpFiles();

    for (const bytes of [Buffer.from('not a photo'), Buffer.alloc(0)]) {
      const res = await upload(form(bytes));
      expect(res.statusCode).toBe(415);
      expect(errorOf(res).message).toBe('Pick a photo (JPG or PNG)');
    }
    const huge = await upload(
      form(Buffer.concat([JPEG.subarray(0, 4), Buffer.alloc(5 * 1024 * 1024)])),
    );
    expect(huge.statusCode).toBe(413);
    expect(errorOf(huge).message).toBe('This photo is too big. Pick one under 5 MB.');
    const wrongField = await upload(form(JPEG, 'file'));
    expect(wrongField.statusCode).toBe(400);
    expect(errorOf(wrongField).message).toBe('Pick a photo (JPG or PNG)');
    const json = await send('POST', '/expense-photos', { photo: 'x' });
    expect(json.statusCode).toBe(400);

    expect(await tmpFiles()).toEqual(before);
    const rows = await tdb.db
      .selectFrom('platform.files')
      .select('id')
      .where('created_by_user_id', '=', owner.id)
      .execute();
    expect(rows).toEqual([]);
  });
});
