import { randomUUID } from 'node:crypto';

import {
  AdvanceEmployeeOptionsResponse,
  AdvancesResponse,
  PayAdvanceResponse,
  PayEmployeeResponse,
  PayPeriodRow,
  PayPeriodsResponse,
  RunningAdvancesResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import { formatPayMonth } from '@vp/domain';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createEmployee,
  createStaffPayment,
  currentPayMonth,
  type EmployeeInput,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const BASE = '/api/admin/v1';
const OWNER_PIN = '482913';

let tdb: TestDb;
let app: FastifyInstance;
let owner: { id: number; mobile: string };
let ownerCookie: string;
let period: { month: string; due_on: string };
const dayOfPeriod = (day: number) => `${period.month.slice(0, 8)}${String(day).padStart(2, '0')}`;
const TODAY = () => dayOfPeriod(2);

beforeEach(async () => {
  tdb = await openTestDb();
  period = await currentPayMonth(tdb.db);
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${TODAY()}T06:00:00.000Z`) });
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OWNER_PIN });
  ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const send = (
  method: 'POST' | 'PUT',
  url: string,
  payload: object,
  options: { cookie?: string; key?: string | null } = {},
) =>
  app.inject({
    method,
    url: `${BASE}${url}`,
    headers: {
      ...CLIENT_HEADERS,
      cookie: options.cookie ?? ownerCookie,
      ...(options.key === null ? {} : { 'idempotency-key': options.key ?? randomUUID() }),
    },
    payload,
  });
const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const pay = (code: string, body: object, options?: { cookie?: string; key?: string | null }) =>
  send('POST', `/employees/${code}/payments`, body, options);
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const monthName = () => formatPayMonth(period.month);
const employeeRow = (id: number) =>
  tdb.db
    .selectFrom('staff.employees')
    .select(['advance_emi_paise'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
const events = (entityId: string) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['text', 'payload'])
    .where('type', '=', 'staff.changed')
    .where('entity_id', '=', entityId)
    .orderBy('seq')
    .execute();

/** An employee owing an advance paid earlier this month. */
async function withAdvance(input: EmployeeInput, advancePaise: number) {
  const employee = await createEmployee(tdb.db, input);
  await createStaffPayment(tdb.db, {
    employeeId: employee.id,
    kind: 'advance',
    amountPaise: advancePaise,
    payMonth: period.month,
    paidOn: dayOfPeriod(1),
    createdByUserId: owner.id,
  });
  return employee;
}

/** Pooja from QA anchor E8: ₹13,000 salary, EMI ₹1,000, ₹2,000 advance outstanding. */
const createPooja = () =>
  withAdvance({ name: 'Pooja Patil', salaryPaise: 1_300_000, emiPaise: 100_000 }, 200_000);

describe('POST /employees/{code}/payments (04 #46)', () => {
  it('books the planned recovery with the first salary payment of the month', async () => {
    const pooja = await createPooja();

    const res = await pay(pooja.code, { kind: 'salary', amountPaise: 800_000, mode: 'upi' });

    expect(res.statusCode).toBe(201);
    const body = PayEmployeeResponse.parse(res.json());
    expect(body.payments).toMatchObject([
      {
        kind: 'recovery',
        amountPaise: 100_000,
        mode: 'deducted',
        reference: 'Advance recovery',
        note: 'Advance balance ₹1,000',
        payMonth: period.month,
        paidOn: TODAY(),
      },
      {
        kind: 'salary',
        amountPaise: 800_000,
        mode: 'upi',
        reference: 'UPI transfer',
        note: 'Part payment · ₹4,000 balance',
      },
    ]);
    expect(body.payments.every((p) => /^SAL-\d{5}$/.test(p.code))).toBe(true);
    expect(body.advance).toBeNull();
    expect(body.salaryCard).toMatchObject({
      recoveryBooked: true,
      duePaise: 1_200_000,
      paidPaise: 800_000,
      leftPaise: 400_000,
      status: 'partial',
    });
    expect(await events(pooja.code)).toEqual([
      {
        text: 'Salary ₹8,000 paid · Pooja Patil',
        payload: { employeeCode: pooja.code, change: 'payment' },
      },
    ]);
  });

  it('caps salary at what is left, then refuses once the month is fully paid', async () => {
    const pooja = await createPooja();
    await pay(pooja.code, { kind: 'salary', amountPaise: 800_000, mode: 'cash' });

    const tooMuch = await pay(pooja.code, { kind: 'salary', amountPaise: 500_000, mode: 'cash' });
    expect(tooMuch.statusCode).toBe(422);
    expect(errorOf(tooMuch)).toMatchObject({
      code: 'SALARY_EXCEEDS_REMAINING',
      message: `Only ₹4,000 of ${monthName()} salary is left. Pay the extra as Bonus.`,
    });

    const rest = PayEmployeeResponse.parse(
      (await pay(pooja.code, { kind: 'salary', amountPaise: 400_000, mode: 'cash' })).json(),
    );
    expect(rest.payments).toMatchObject([{ kind: 'salary', reference: 'Cash voucher', note: '' }]);
    expect(rest.salaryCard.status).toBe('paid');

    const again = await pay(pooja.code, { kind: 'salary', amountPaise: 100, mode: 'cash' });
    expect(again.statusCode).toBe(422);
    expect(errorOf(again)).toMatchObject({
      code: 'SALARY_ALREADY_PAID',
      message: `${monthName()} salary is already fully paid. Use Advance or Bonus.`,
    });
  });

  it('sets the deduction to 0 once the recovery clears the advance', async () => {
    const employee = await withAdvance({ salaryPaise: 1_000_000, emiPaise: 100_000 }, 100_000);

    await pay(employee.code, { kind: 'salary', amountPaise: 900_000, mode: 'bank' });

    expect((await employeeRow(employee.id)).advance_emi_paise).toBe(0);
  });

  it('pays a bonus with no recovery and no upper limit', async () => {
    const pooja = await createPooja();

    const body = PayEmployeeResponse.parse(
      (await pay(pooja.code, { kind: 'bonus', amountPaise: 5_000_000, mode: 'cash' })).json(),
    );

    expect(body.payments).toMatchObject([{ kind: 'bonus', amountPaise: 5_000_000 }]);
    expect(body.salaryCard).toMatchObject({ recoveryBooked: false, paidPaise: 0 });
    expect((await events(pooja.code))[0]?.text).toBe('Bonus ₹50,000 paid · Pooja Patil');
  });

  it('pays an advance: an ADV code, the monthly instalment and a higher deduction', async () => {
    const employee = await createEmployee(tdb.db, { name: 'Ravi Kumar', salaryPaise: 1_000_000 });

    const body = PayEmployeeResponse.parse(
      (
        await pay(employee.code, {
          kind: 'advance',
          amountPaise: 250_000,
          mode: 'cash',
          recoveryMonths: 3,
        })
      ).json(),
    );

    expect(body.advance?.code).toMatch(/^ADV-\d{3}$/);
    expect(body.advance?.perMonthPaise).toBe(83_400);
    expect(body.payments).toMatchObject([
      {
        kind: 'advance',
        amountPaise: 250_000,
        reference: 'Cash voucher',
        note: `${body.advance?.code ?? ''} · recover ₹834 × 3 months`,
      },
    ]);
    const advance = await tdb.db
      .selectFrom('staff.advances')
      .select(['status', 'reason', 'recovery_months', 'staff_payment_id'])
      .where('code', '=', body.advance?.code ?? '')
      .executeTakeFirstOrThrow();
    expect(advance).toMatchObject({ status: 'paid', reason: 'Advance', recovery_months: 3 });
    expect(advance.staff_payment_id).not.toBeNull();
    expect((await employeeRow(employee.id)).advance_emi_paise).toBe(83_400);
    const audit = await tdb.db
      .selectFrom('platform.audit_log')
      .select(['action', 'entity_type', 'entity_id'])
      .where('entity_id', 'in', [body.advance?.code ?? '', employee.code])
      .orderBy('id')
      .execute();
    expect(audit).toEqual([
      { action: 'advance.create', entity_type: 'advance', entity_id: body.advance?.code },
      { action: 'payroll.payment', entity_type: 'employee', entity_id: employee.code },
    ]);
    expect(await events(employee.code)).toMatchObject([
      { text: 'Advance ₹2,500 paid · Ravi Kumar', payload: { change: 'advance' } },
    ]);
  });

  it('refuses an advance above one month’s salary, naming the salary only to the owner', async () => {
    const employee = await createEmployee(tdb.db, { salaryPaise: 2_500_000 });
    const body = { kind: 'advance', amountPaise: 2_600_000, mode: 'cash' };

    const asOwner = await pay(employee.code, body);
    expect(asOwner.statusCode).toBe(422);
    expect(errorOf(asOwner).message).toBe(
      'An advance can’t be more than one month’s salary (₹25,000).',
    );
    const asManager = await pay(employee.code, body, { cookie: await managerCookie() });
    expect(errorOf(asManager).message).toBe('An advance can’t be more than one month’s salary.');
  });

  it('allows an advance of exactly one month’s salary, and not one paisa more', async () => {
    const employee = await createEmployee(tdb.db, { salaryPaise: 1_500_000 });
    const advance = (amountPaise: number) =>
      pay(employee.code, { kind: 'advance', amountPaise, mode: 'cash' });

    expect((await advance(1_500_000)).statusCode).toBe(201);
    // Per advance: the one just paid is not added to the next (04 #46).
    expect((await advance(1_500_000)).statusCode).toBe(201);
    const tooMuch = await advance(1_500_001);
    expect(tooMuch.statusCode).toBe(422);
    expect(errorOf(tooMuch)).toMatchObject({
      code: 'ADVANCE_EXCEEDS_SALARY',
      message: 'An advance can’t be more than one month’s salary (₹15,000).',
    });
  });

  it('checks the permission by kind; a Manager paying an advance sees no salary figures', async () => {
    const employee = await createEmployee(tdb.db);
    const cookie = await managerCookie();

    const salary = await pay(
      employee.code,
      { kind: 'salary', amountPaise: 100, mode: 'cash' },
      { cookie },
    );
    expect(salary.statusCode).toBe(403);

    const advance = await pay(
      employee.code,
      { kind: 'advance', amountPaise: 100_000, mode: 'cash' },
      { cookie },
    );
    expect(advance.statusCode).toBe(201);
    const body = PayEmployeeResponse.parse(advance.json());
    expect('grossPaise' in body.salaryCard).toBe(false);
    expect(body.payments.every((p) => !('amountPaise' in p))).toBe(true);
  });

  it('refuses inactive employees and unknown codes', async () => {
    const leaver = await createEmployee(tdb.db, { active: false });
    const inactive = await pay(leaver.code, { kind: 'bonus', amountPaise: 100, mode: 'cash' });
    expect(inactive.statusCode).toBe(422);
    expect(errorOf(inactive).message).toBe('This employee is inactive.');
    expect(
      (await pay('EMP-404', { kind: 'bonus', amountPaise: 100, mode: 'cash' })).statusCode,
    ).toBe(404);
  });

  it('pays once per Idempotency-Key and replays the answer', async () => {
    const pooja = await createPooja();
    const key = randomUUID();
    const body = { kind: 'salary', amountPaise: 800_000, mode: 'cash' };

    const first = await pay(pooja.code, body, { key });
    const replay = await pay(pooja.code, body, { key });

    expect(replay.statusCode).toBe(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.json()).toEqual(first.json());
    const salaries = await tdb.db
      .selectFrom('staff.staff_payments')
      .select('id')
      .where('kind', '=', 'salary')
      .where('employee_id', '=', pooja.id)
      .execute();
    expect(salaries).toHaveLength(1);

    const changed = await pay(pooja.code, { ...body, amountPaise: 700_000 }, { key });
    expect(errorOf(changed)).toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
      message: 'This request was already sent with different details.',
    });
    const noKey = await pay(pooja.code, body, { key: null });
    expect(noKey.statusCode).toBe(400);
  });
});

// Review PR #1, F-01 (decided 2026-12-04): a planned recovery that nobody's salary payment booked
// is booked when the month closes, that is when the next pay month is opened.
describe('closing a month books its planned recovery (review F-01)', () => {
  /** The month's sums from the payments table, and the advance balance afterwards. */
  const monthOf = async (employeeId: number, month: string) => {
    const rows = await tdb.db
      .selectFrom('staff.staff_payments')
      .select(['kind', 'amount_paise', 'mode', 'reference', 'note'])
      .where('employee_id', '=', employeeId)
      .where('pay_month', '=', month)
      .execute();
    const sum = (kind: string) =>
      rows.filter((r) => r.kind === kind).reduce((total, r) => total + r.amount_paise, 0);
    const balance = await tdb.db
      .selectFrom('staff.employee_balances')
      .select('balance_paise')
      .where('employee_id', '=', employeeId)
      .executeTakeFirst();
    const employee = await employeeRow(employeeId);
    return {
      salary: sum('salary'),
      recovery: sum('recovery'),
      recoveries: rows.filter((r) => r.kind === 'recovery'),
      balance: balance?.balance_paise ?? 0,
      emi: employee.advance_emi_paise,
    };
  };
  /** Opens the next pay month on its first day, closing the current one. */
  const openNextMonth = async () => {
    const next = new Date(`${period.month}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const nextMonth = next.toISOString().slice(0, 10);
    const later = await buildTestApp({
      db: tdb.db,
      clock: fixedClock(`${nextMonth}T06:00:00.000Z`),
    });
    try {
      const cookie = await loginCookie(later, owner.mobile, OWNER_PIN);
      const res = await later.inject({
        method: 'POST',
        url: `${BASE}/pay-periods`,
        headers: { ...CLIENT_HEADERS, cookie },
        payload: { month: nextMonth },
      });
      expect(res.statusCode, res.body).toBe(201);
    } finally {
      await later.close();
    }
  };

  it('case A: a one-month advance of the whole salary is recovered from that salary', async () => {
    const employee = await createEmployee(tdb.db, { salaryPaise: 1_000_000 });
    await pay(employee.code, {
      kind: 'advance',
      amountPaise: 1_000_000,
      mode: 'cash',
      recoveryMonths: 1,
    });

    await openNextMonth();

    const closed = await monthOf(employee.id, period.month);
    expect(closed.salary + closed.recovery).toBe(1_000_000);
    expect(closed.recoveries).toEqual([
      {
        kind: 'recovery',
        amount_paise: 1_000_000,
        mode: 'deducted',
        reference: 'Advance recovery',
        note: 'Advance balance ₹0',
      },
    ]);
    expect(closed.balance).toBe(0);
    expect(closed.emi).toBe(0); // nothing left to recover
  });

  it('case B: what is left of a part-paid salary is recovered, the rest next month', async () => {
    const employee = await createEmployee(tdb.db, { salaryPaise: 1_000_000 });
    await pay(employee.code, { kind: 'salary', amountPaise: 900_000, mode: 'cash' });
    await pay(employee.code, {
      kind: 'advance',
      amountPaise: 200_000,
      mode: 'cash',
      recoveryMonths: 1,
    });

    await openNextMonth();

    const closed = await monthOf(employee.id, period.month);
    expect(closed.salary + closed.recovery).toBe(1_000_000); // the ₹1,000 is no longer lost
    expect(closed.balance).toBe(100_000);
    expect(closed.emi).toBe(200_000); // the rest comes off next month's salary
  });

  it('books nothing twice, and nothing for someone with no advance', async () => {
    const pooja = await createPooja(); // ₹1,000 EMI, ₹2,000 owed
    await pay(pooja.code, { kind: 'salary', amountPaise: 400_000, mode: 'cash' }); // books ₹1,000
    const plain = await createEmployee(tdb.db);

    await openNextMonth();

    expect((await monthOf(pooja.id, period.month)).recoveries).toHaveLength(1);
    expect((await monthOf(plain.id, period.month)).recoveries).toEqual([]);
  });
});

describe('PUT /employees/{code}/advance-emi (04 #47)', () => {
  it('sets the monthly deduction up to the advance balance', async () => {
    const employee = await withAdvance({ name: 'Sana Mirza', emiPaise: 50_000 }, 300_000);

    const res = await send('PUT', `/employees/${employee.code}/advance-emi`, {
      advanceEmiPaise: 100_000,
    });

    expect(res.json()).toEqual({ advanceEmiPaise: 100_000, monthsLeft: 3 });
    expect(await events(employee.code)).toMatchObject([
      { text: 'Advance deduction changed · Sana Mirza', payload: { change: 'emi' } },
    ]);
    const tooHigh = await send('PUT', `/employees/${employee.code}/advance-emi`, {
      advanceEmiPaise: 300_100,
    });
    expect(errorOf(tooHigh)).toMatchObject({
      code: 'EMI_OUT_OF_RANGE',
      message: 'The monthly deduction can’t be more than the advance balance.',
    });
    const asManager = await send(
      'PUT',
      `/employees/${employee.code}/advance-emi`,
      { advanceEmiPaise: 0 },
      { cookie: await managerCookie() },
    );
    expect(asManager.statusCode).toBe(403);
  });
});

describe('pay months (04 #48, #49)', () => {
  /** The month after the current one, and an app whose clock is on its first day. */
  const nextMonthApp = async () => {
    const next = new Date(`${period.month}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const month = next.toISOString().slice(0, 10);
    const later = await buildTestApp({ db: tdb.db, clock: fixedClock(`${month}T06:00:00.000Z`) });
    const cookie = await loginCookie(later, owner.mobile, OWNER_PIN);
    const open = (body: object, as = cookie) =>
      later.inject({
        method: 'POST',
        url: `${BASE}/pay-periods`,
        headers: { ...CLIENT_HEADERS, cookie: as },
        payload: body,
      });
    return { month, later, cookie, open };
  };

  it('lists pay months newest first and opens the next one, closing the current', async () => {
    const before = PayPeriodsResponse.parse((await get('/pay-periods')).json());
    expect(before.items[0]).toMatchObject({ month: period.month, isCurrent: true, closedAt: null });
    const { month, later, open } = await nextMonthApp();
    try {
      const opened = await open({ month });

      expect(opened.statusCode).toBe(201);
      const after = new Date(`${month}T00:00:00Z`);
      after.setUTCMonth(after.getUTCMonth() + 1);
      expect(PayPeriodRow.parse(opened.json())).toEqual({
        month,
        dueOn: `${after.toISOString().slice(0, 8)}05`,
        closedAt: null,
        isCurrent: true,
      });
      const now = PayPeriodsResponse.parse((await get('/pay-periods')).json());
      expect(now.items[1]).toMatchObject({ month: period.month, isCurrent: false });
      expect(now.items[1]?.closedAt).not.toBeNull();
      const manager = await loginCookie(later, (await createAdminUser(tdb.db)).mobile);
      expect((await open({ month }, manager)).statusCode).toBe(403);
    } finally {
      await later.close();
    }
  });

  it('opens only the month the screen expects, once, and not before it starts (review F-19)', async () => {
    const { month, later, open } = await nextMonthApp();
    try {
      // A second click on the same screen: that month is already open.
      expect((await open({ month })).statusCode).toBe(201);
      const again = await open({ month });
      expect(again.statusCode).toBe(409);
      expect(errorOf(again).code).toBe('PAY_PERIOD_EXISTS');
      // The month after has not started yet.
      const after = new Date(`${month}T00:00:00Z`);
      after.setUTCMonth(after.getUTCMonth() + 1);
      const early = await open({ month: after.toISOString().slice(0, 10) });
      expect(early.statusCode).toBe(400);
      expect(errorOf(early).details).toEqual({
        fieldErrors: { month: 'This pay month has not started yet.' },
      });
      expect((await open({})).statusCode).toBe(400); // the screen must say which month
    } finally {
      await later.close();
    }
  });

  it('takes a due date on or after the first day of the month (review F-19)', async () => {
    const { month, later, open } = await nextMonthApp();
    try {
      const before = new Date(`${month}T00:00:00Z`);
      before.setUTCDate(0); // the last day of the month before
      const res = await open({ month, dueOn: before.toISOString().slice(0, 10) });
      expect(res.statusCode).toBe(400);
      expect(errorOf(res).details).toEqual({
        fieldErrors: { dueOn: 'The due date can’t be before the pay month starts.' },
      });
      expect((await open({ month, dueOn: month })).statusCode).toBe(201);
    } finally {
      await later.close();
    }
  });
});

describe('POST /advances (04 #50)', () => {
  it('pays an advance with its reason, for the Manager too', async () => {
    const employee = await withAdvance({ salaryPaise: 1_000_000, emiPaise: 50_000 }, 100_000);

    const res = await send(
      'POST',
      '/advances',
      {
        employeeCode: employee.code,
        amountPaise: 300_000,
        reason: 'School fees',
        recoveryMonths: 2,
        mode: 'upi',
      },
      { cookie: await managerCookie() },
    );

    expect(res.statusCode).toBe(201);
    const body = PayAdvanceResponse.parse(res.json());
    expect(body.advance).toMatchObject({
      amountPaise: 300_000,
      reason: 'School fees',
      recoveryMonths: 2,
      perMonthPaise: 150_000,
    });
    expect(body.employee).toEqual({
      code: employee.code,
      advanceBalancePaise: 400_000,
      advanceEmiPaise: 200_000,
    });
  });

  it('answers with the modal copy', async () => {
    const employee = await createEmployee(tdb.db);
    const missing = await send('POST', '/advances', { recoveryMonths: 2, mode: 'cash' });
    expect(errorOf(missing).message).toBe('Pick the employee.');
    const noReason = await send('POST', '/advances', {
      employeeCode: employee.code,
      amountPaise: 100_000,
      recoveryMonths: 2,
      mode: 'cash',
    });
    expect(errorOf(noReason).message).toBe('Add a short reason.');
  });
});

describe('advance lists (04 #51–#53)', () => {
  const advance = (employeeCode: string, amountPaise: number) =>
    send('POST', '/advances', {
      employeeCode,
      amountPaise,
      reason: 'Festival',
      recoveryMonths: 1,
      mode: 'cash',
    });

  it('pages the advance history, newest first', async () => {
    const employee = await createEmployee(tdb.db, { salaryPaise: 1_000_000 });
    const codes: string[] = [];
    for (const amount of [10_000, 20_000, 30_000]) {
      codes.push(
        PayAdvanceResponse.parse((await advance(employee.code, amount)).json()).advance.code,
      );
    }

    const first = AdvancesResponse.parse((await get('/advances?limit=2')).json());
    expect(first.items.map((i) => i.code)).toEqual([codes[2], codes[1]]);
    expect(first.items[0]).toMatchObject({ reference: 'Cash voucher', perMonthPaise: 30_000 });
    expect(first.nextCursor).not.toBeNull();
    const second = AdvancesResponse.parse(
      (await get(`/advances?limit=2&cursor=${first.nextCursor ?? ''}`)).json(),
    );
    expect(second.items[0]?.code).toBe(codes[0]);
    expect((await get('/advances?cursor=not-a-cursor')).statusCode).toBe(400);
  });

  it('lists running advances with their next deduction', async () => {
    const before = RunningAdvancesResponse.parse((await get('/advances/running')).json());
    const planned = await withAdvance({ emiPaise: 50_000 }, 200_000);
    const booked = await withAdvance({ salaryPaise: 1_000_000, emiPaise: 50_000 }, 200_000);
    await pay(booked.code, { kind: 'salary', amountPaise: 100_000, mode: 'cash' });
    const notSet = await withAdvance({}, 100_000);
    const nextMonth = await withAdvance({ active: false, emiPaise: 50_000 }, 100_000);

    const running = RunningAdvancesResponse.parse((await get('/advances/running')).json());

    const deduction = (code: string) =>
      running.items.find((item) => item.employee.code === code)?.nextDeduction;
    expect(deduction(planned.code)).toEqual({ kind: 'planned', amountPaise: 50_000 });
    expect(deduction(booked.code)).toEqual({ kind: 'booked', amountPaise: 50_000 });
    expect(deduction(notSet.code)).toEqual({ kind: 'not_set' });
    expect(deduction(nextMonth.code)).toEqual({ kind: 'next_month' });
    expect(running.kpis.staffWithAdvance - before.kpis.staffWithAdvance).toBe(4);
    expect(running.kpis.outstandingPaise - before.kpis.outstandingPaise).toBe(550_000);
    expect(running.payPeriod).toEqual({ month: period.month });
  });

  it('offers active employees for the advance modal, with the salary for the owner only', async () => {
    const employee = await withAdvance({ salaryPaise: 1_200_000, emiPaise: 50_000 }, 100_000);
    const leaver = await createEmployee(tdb.db, { active: false });

    const asOwner = AdvanceEmployeeOptionsResponse.parse(
      (await get('/advances/employee-options')).json(),
    );
    expect(asOwner.items.find((i) => i.code === employee.code)).toMatchObject({
      advanceBalancePaise: 100_000,
      advanceEmiPaise: 50_000,
      monthlySalaryPaise: 1_200_000,
    });
    expect(asOwner.items.some((i) => i.code === leaver.code)).toBe(false);

    const asManager = AdvanceEmployeeOptionsResponse.parse(
      (await get('/advances/employee-options', await managerCookie())).json(),
    );
    expect(asManager.items.every((i) => !('monthlySalaryPaise' in i))).toBe(true);
  });
});
