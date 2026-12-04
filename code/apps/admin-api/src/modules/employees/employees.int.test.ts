import {
  AddEmployeeResponse,
  EmployeeConflictDetails,
  EmployeeDetail,
  EmployeesResponse,
  UpdateEmployeeResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import argon2 from 'argon2';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { latestAuditId, latestEventSeq } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createEmployee,
  createStaffPayment,
  createTerminal,
  currentPayMonth,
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
/** The current pay month (`YYYY-MM-01`) and its due date; the clock stands on its 2nd day. */
let period: { month: string; due_on: string };
const dayOfPeriod = (day: number) => `${period.month.slice(0, 8)}${String(day).padStart(2, '0')}`;

beforeEach(async () => {
  tdb = await openTestDb();
  period = await currentPayMonth(tdb.db);
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(`${dayOfPeriod(2)}T06:00:00.000Z`) });
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OWNER_PIN });
  ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const post = (url: string, payload: object, cookie = ownerCookie) =>
  app.inject({
    method: 'POST',
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie },
    payload,
  });
const patch = (code: string, payload: object, version: number, cookie = ownerCookie) =>
  app.inject({
    method: 'PATCH',
    url: `${BASE}/employees/${code}`,
    headers: { ...CLIENT_HEADERS, cookie, 'if-match': `"${String(version)}"` },
    payload,
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const list = async (query = '', cookie = ownerCookie) =>
  EmployeesResponse.parse((await get(`/employees${query}`, cookie)).json());
const detail = async (code: string, cookie = ownerCookie) =>
  EmployeeDetail.parse((await get(`/employees/${code}`, cookie)).json());
const events = (type: string, entityId: string) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['activity_type', 'text', 'payload'])
    .where('type', '=', type)
    .where('entity_id', '=', entityId)
    .orderBy('seq')
    .execute();
const audits = (action: string, entityId: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['actor_id', 'before', 'after'])
    .where('action', '=', action)
    .where('entity_id', '=', entityId)
    .execute();

/** Pooja from the design's QA anchor E8: ₹13,000 salary, ₹8,000 paid, EMI ₹1,000, ₹2,000 owed. */
async function createPooja() {
  const pooja = await createEmployee(tdb.db, {
    name: 'Pooja Patil',
    salaryPaise: 1_300_000,
    emiPaise: 100_000,
  });
  const payment = { employeeId: pooja.id, payMonth: period.month, createdByUserId: owner.id };
  await createStaffPayment(tdb.db, {
    ...payment,
    kind: 'advance',
    amountPaise: 200_000,
    paidOn: dayOfPeriod(1),
  });
  await createStaffPayment(tdb.db, {
    ...payment,
    kind: 'salary',
    amountPaise: 800_000,
    paidOn: dayOfPeriod(2),
  });
  return pooja;
}

describe('GET /employees (04 #42)', () => {
  it('lists everyone with this month’s pay status and counts them in the KPIs', async () => {
    const before = (await list()).summary;
    const pooja = await createPooja();
    const ramesh = await createEmployee(tdb.db, { name: 'Ramesh Kumar', salaryPaise: 1_000_000 });
    await createStaffPayment(tdb.db, {
      employeeId: ramesh.id,
      kind: 'salary',
      amountPaise: 1_000_000,
      payMonth: period.month,
      paidOn: dayOfPeriod(1),
      createdByUserId: owner.id,
    });
    const leaver = await createEmployee(tdb.db, { name: 'Old Hand', active: false });

    const { items, summary } = await list();

    const row = (code: string) => items.find((item) => item.code === code);
    expect(row(pooja.code)).toMatchObject({
      monthlySalaryPaise: 1_300_000,
      status: 'active',
      pay: { status: 'partial', leftPaise: 400_000, lastSalaryPaidOn: dayOfPeriod(2) },
      posLogin: null,
    });
    expect(row(ramesh.code)?.pay).toEqual({
      status: 'paid',
      leftPaise: 0,
      lastSalaryPaidOn: dayOfPeriod(1),
    });
    expect(row(leaver.code)?.pay.status).toBe('inactive');
    const codes = items.map((item) => item.code);
    expect(codes).toEqual([...codes].sort());

    expect(summary.activeCount - before.activeCount).toBe(2);
    expect(summary.inactiveCount - before.inactiveCount).toBe(1);
    expect(summary.paidCount - before.paidCount).toBe(1);
    expect(summary.stillToPayCount - before.stillToPayCount).toBe(1);
    expect((summary.monthlyPayrollPaise ?? 0) - (before.monthlyPayrollPaise ?? 0)).toBe(2_300_000);
    expect((summary.stillToPayPaise ?? 0) - (before.stillToPayPaise ?? 0)).toBe(400_000);
    expect(summary.chipCounts.all - before.chipCounts.all).toBe(3);
    expect(summary.chipCounts.partial - before.chipCounts.partial).toBe(1);
    expect(summary.payPeriod).toEqual({ month: period.month, dueOn: period.due_on });
    expect(summary.nextEmployeeCode).toMatch(/^EMP-\d{3,}$/);
  });

  it('leaves every salary figure out for the Manager', async () => {
    const pooja = await createPooja();

    const { items, summary } = await list('', await managerCookie());

    const row = items.find((item) => item.code === pooja.code);
    expect(row).toBeDefined();
    expect(row && 'monthlySalaryPaise' in row).toBe(false);
    expect(row && 'leftPaise' in row.pay).toBe(false);
    expect(row?.pay.status).toBe('partial');
    expect('monthlyPayrollPaise' in summary).toBe(false);
    expect('stillToPayPaise' in summary).toBe(false);
  });

  it('finds people by name, code or mobile digits, and by pay status', async () => {
    const zubin = await createEmployee(tdb.db, { name: 'Zubin Quraishi' });
    const pooja = await createPooja();
    const codesFor = async (query: string) => (await list(query)).items.map((item) => item.code);

    expect(await codesFor('?q=zubin%20QUR')).toEqual([zubin.code]);
    expect(await codesFor(`?q=${zubin.code.toLowerCase()}`)).toEqual([zubin.code]);
    expect(await codesFor(`?q=${zubin.mobile.slice(-6)}`)).toEqual([zubin.code]);
    const partial = await codesFor('?payStatus=partial');
    expect(partial).toContain(pooja.code);
    expect(partial).not.toContain(zubin.code);
  });
});

describe('GET /employees/{code} (04 #43)', () => {
  it('shows details, stats, this month’s salary card and every payment, newest first', async () => {
    const pooja = await createPooja();

    const res = await get(`/employees/${pooja.code}`);

    expect(res.statusCode).toBe(200);
    const body = EmployeeDetail.parse(res.json());
    expect(res.headers.etag).toBe(`"${String(body.version)}"`);
    expect(body.salaryCard).toEqual({
      payMonth: period.month,
      dueOn: period.due_on,
      grossPaise: 1_300_000,
      recoveryPaise: 100_000,
      recoveryBooked: false,
      duePaise: 1_200_000,
      paidPaise: 800_000,
      leftPaise: 400_000,
      status: 'partial',
    });
    expect(body.stats).toEqual({
      salaryPaidThisYearPaise: 800_000,
      salaryPaymentsCount: 1,
      advanceBalancePaise: 200_000,
      advanceEmiPaise: 100_000,
    });
    expect(body.payments.map((p) => [p.kind, p.amountPaise])).toEqual([
      ['salary', 800_000],
      ['advance', 200_000],
    ]);
    expect(body.details).toMatchObject({ weeklyOff: 'Sunday', salaryAccountMasked: 'Not added' });
  });

  it('hides the salary account and every amount from the Manager', async () => {
    const pooja = await createPooja();

    const body = await detail(pooja.code, await managerCookie());

    expect('salaryAccountMasked' in body.details).toBe(false);
    expect(body.stats).toEqual({ salaryPaymentsCount: 1 });
    expect(body.salaryCard).toEqual({
      payMonth: period.month,
      dueOn: period.due_on,
      recoveryBooked: false,
      status: 'partial',
    });
    expect(body.payments.every((p) => !('amountPaise' in p))).toBe(true);
  });

  it('answers 404 for an unknown code', async () => {
    expect((await get('/employees/EMP-404')).statusCode).toBe(404);
  });
});

describe('POST /employees (04 #44)', () => {
  const imran = {
    name: 'Imran Shaikh',
    mobile: '+91 70000 99901',
    monthlySalaryPaise: 1_200_000,
    designation: 'delivery_rider',
    createPosLogin: true,
  };

  it('adds an employee with the defaults, an EMP code, a staff event and an audit row', async () => {
    const res = await post('/employees', { ...imran, joinedOn: period.month });

    expect(res.statusCode).toBe(201);
    const { employee, posLogin } = AddEmployeeResponse.parse(res.json());
    expect(res.headers.location).toBe(`/api/admin/v1/employees/${employee.code}`); // review F-14
    expect(posLogin).toBeNull(); // only Cashier and Store manager get a POS login
    expect(employee).toMatchObject({
      name: 'Imran Shaikh',
      designation: 'Delivery rider',
      shiftText: '9 AM – 6 PM',
      mobile: '7000099901',
      status: 'active',
      monthlySalaryPaise: 1_200_000,
      pay: { status: 'pending', leftPaise: 1_200_000, lastSalaryPaidOn: null },
      posLogin: null,
    });
    expect(employee.code).toMatch(/^EMP-\d{3,}$/);
    expect(await events('staff.changed', employee.code)).toEqual([
      {
        activity_type: 'staff',
        text: 'Imran Shaikh added to staff',
        payload: { employeeCode: employee.code, change: 'employee_created' },
      },
    ]);
    expect(await audits('employee.create', employee.code)).toHaveLength(1);
    const stored = await tdb.db
      .selectFrom('staff.employees')
      .select(['weekly_off', 'id_proof_masked', 'salary_account_masked', 'email'])
      .where('code', '=', employee.code)
      .executeTakeFirstOrThrow();
    expect(stored).toEqual({
      weekly_off: 'Sunday',
      id_proof_masked: 'Not added',
      salary_account_masked: 'Not added',
      email: '',
    });
  });

  it('gives a Cashier a POS login with a 4-digit PIN shown once', async () => {
    const res = await post('/employees', {
      ...imran,
      designation: 'cashier',
      joinedOn: period.month,
    });

    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const { employee, posLogin } = AddEmployeeResponse.parse(res.json());
    expect(posLogin).toMatchObject({ role: 'cashier' });
    expect(posLogin?.cashierCode).toMatch(/^CSH-\d{3,}$/);
    expect(employee.posLogin).toEqual({
      cashierCode: posLogin?.cashierCode,
      role: 'cashier',
      active: true,
    });
    const cashier = await tdb.db
      .selectFrom('staff.cashiers')
      .select(['name', 'short_name', 'mobile', 'pin_hash', 'active'])
      .where('code', '=', posLogin?.cashierCode ?? '')
      .executeTakeFirstOrThrow();
    expect(cashier).toMatchObject({
      name: 'Imran Shaikh',
      short_name: 'Imran',
      mobile: '7000099901',
      active: true,
    });
    expect(await argon2.verify(cashier.pin_hash, posLogin?.pin ?? '')).toBe(true);
    expect(await events('cashier.updated', posLogin?.cashierCode ?? '')).toEqual([
      {
        activity_type: 'pos',
        text: 'Cashier Imran Shaikh created',
        payload: { cashierCode: posLogin?.cashierCode, change: 'created' },
      },
    ]);
    const [audit] = await audits('cashier.create', posLogin?.cashierCode ?? '');
    expect(JSON.stringify(audit)).not.toContain(posLogin?.pin ?? 'no pin');
  });

  it('signs a Store manager in to the POS as a manager', async () => {
    const res = await post('/employees', {
      ...imran,
      designation: 'store_manager',
      joinedOn: period.month,
    });
    expect(AddEmployeeResponse.parse(res.json()).posLogin?.role).toBe('manager');
  });

  it('refuses a mobile number already on the staff list', async () => {
    const existing = await createEmployee(tdb.db);
    const res = await post('/employees', {
      ...imran,
      mobile: existing.mobile,
      joinedOn: period.month,
    });
    expect(res.statusCode).toBe(409);
    expect(errorOf(res)).toMatchObject({
      code: 'DUPLICATE_EMPLOYEE_MOBILE',
      message: 'This mobile number is already on the staff list.',
    });
  });

  it('refuses a POS login an active cashier’s name already has, and adds nothing', async () => {
    await createCashier(tdb.db, { pin: '1111', name: 'imran shaikh' });
    const eventsBefore = await latestEventSeq(tdb.db);
    const auditsBefore = await latestAuditId(tdb.db);

    const res = await post('/employees', {
      ...imran,
      designation: 'cashier',
      joinedOn: period.month,
    });

    expect(res.statusCode).toBe(409);
    expect(errorOf(res)).toMatchObject({
      code: 'DUPLICATE_CASHIER_NAME',
      message: 'An active cashier with this name already exists.',
    });
    const added = await tdb.db
      .selectFrom('staff.employees')
      .select('id')
      .where('mobile', '=', '7000099901')
      .execute();
    expect(added).toEqual([]);
    // The employee and its event were written before the login failed: all of it is undone.
    expect(await latestEventSeq(tdb.db)).toBe(eventsBefore);
    expect(await latestAuditId(tdb.db)).toBe(auditsBefore);
  });

  it('is for the owner only', async () => {
    const res = await post(
      '/employees',
      { ...imran, joinedOn: period.month },
      await managerCookie(),
    );
    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /employees/{code} (04 #45)', () => {
  it('saves the changed fields, reads "Cash only" as cash pay, and audits before and after', async () => {
    const employee = await createEmployee(tdb.db, { name: 'Sana Mirza', salaryPaise: 1_200_000 });
    const { version } = await detail(employee.code);

    const res = await patch(
      employee.code,
      {
        designation: 'Senior cashier',
        monthlySalaryPaise: 1_400_000,
        mobile: '+91 70000 88801',
        salaryAccountMasked: 'Cash only',
      },
      version,
    );

    expect(res.statusCode).toBe(200);
    const body = UpdateEmployeeResponse.parse(res.json());
    expect(body).toMatchObject({
      employee: {
        designation: 'Senior cashier',
        monthlySalaryPaise: 1_400_000,
        mobile: '7000088801',
      },
      cashierDisabled: false,
    });
    const stored = await detail(employee.code);
    expect(stored.details).toMatchObject({ salaryAccountMasked: 'Cash only', paysCashOnly: true });
    expect(await audits('employee.update', employee.code)).toEqual([
      {
        actor_id: owner.id,
        before: {
          designation: 'Store manager',
          monthlySalaryPaise: 1_200_000,
          mobile: employee.mobile,
          salaryAccountMasked: 'Not added',
        },
        after: {
          designation: 'Senior cashier',
          monthlySalaryPaise: 1_400_000,
          mobile: '7000088801',
          salaryAccountMasked: 'Cash only',
        },
      },
    ]);
    expect(await events('staff.changed', employee.code)).toMatchObject([
      { activity_type: 'staff', text: 'Sana Mirza updated' },
    ]);
  });

  it('refuses a stale version and returns the employee as they are now', async () => {
    const employee = await createEmployee(tdb.db);
    const { version } = await detail(employee.code);

    const res = await patch(employee.code, { designation: 'Packer' }, version - 1);

    expect(res.statusCode).toBe(412);
    const error = errorOf(res);
    expect(error.code).toBe('PRECONDITION_FAILED');
    expect(EmployeeConflictDetails.parse(error.details).current.code).toBe(employee.code);
  });

  it("refuses another employee's mobile, and 6 or more digits in a row in masked fields", async () => {
    const employee = await createEmployee(tdb.db);
    const other = await createEmployee(tdb.db);
    const { version } = await detail(employee.code);

    const taken = await patch(employee.code, { mobile: other.mobile }, version);
    expect(taken.statusCode).toBe(409);
    expect(errorOf(taken).message).toBe('This mobile number belongs to another employee.');

    const masked = await patch(employee.code, { salaryAccountMasked: 'HDFC 50100234567' }, version);
    expect(masked.statusCode).toBe(400);
    expect(errorOf(masked).message).toBe('Enter only the last 4 digits, e.g. HDFC •••• 2207.');
  });

  it('switches the Manager login off and signs it out when the employee leaves (review F-20)', async () => {
    const employee = await createEmployee(tdb.db);
    const manager = await createAdminUser(tdb.db);
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ employee_id: employee.id })
      .where('id', '=', manager.id)
      .execute();
    const session = await loginCookie(app, manager.mobile);
    const { version } = await detail(employee.code);

    const res = await patch(employee.code, { status: 'inactive' }, version);

    expect(res.statusCode).toBe(200);
    const login = await tdb.db
      .selectFrom('platform.admin_users')
      .select('active')
      .where('id', '=', manager.id)
      .executeTakeFirstOrThrow();
    expect(login.active).toBe(false);
    const me = await app.inject({ url: '/api/admin/v1/auth/me', headers: { cookie: session } });
    expect(me.statusCode).toBe(401);
    const audit = await tdb.db
      .selectFrom('platform.audit_log')
      .select('action')
      .where('entity_type', '=', 'admin_user')
      .where('entity_id', '=', String(manager.id))
      .execute();
    expect(audit.map((a) => a.action)).toContain('admin_user.deactivate');
  });

  it('never switches off the owner’s login (review F-20)', async () => {
    const employee = await createEmployee(tdb.db);
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ employee_id: employee.id })
      .where('id', '=', owner.id)
      .execute();
    const { version } = await detail(employee.code);

    expect((await patch(employee.code, { status: 'inactive' }, version)).statusCode).toBe(200);

    const login = await tdb.db
      .selectFrom('platform.admin_users')
      .select('active')
      .where('id', '=', owner.id)
      .executeTakeFirstOrThrow();
    expect(login.active).toBe(true);
  });

  it('switches the POS login off when the employee leaves, and not back on when they return', async () => {
    const employee = await createEmployee(tdb.db);
    const cashier = await createCashier(tdb.db, { pin: '1357', employeeId: employee.id });
    const terminal = await createTerminal(tdb.db, { assignedCashierId: cashier.id });
    const { version } = await detail(employee.code);

    const left = UpdateEmployeeResponse.parse(
      (await patch(employee.code, { status: 'inactive' }, version)).json(),
    );

    expect(left.cashierDisabled).toBe(true);
    expect(left.employee.posLogin).toEqual({
      cashierCode: cashier.code,
      role: 'cashier',
      active: false,
    });
    const counter = await tdb.db
      .selectFrom('staff.terminals')
      .select('assigned_cashier_id')
      .where('id', '=', terminal.id)
      .executeTakeFirstOrThrow();
    expect(counter.assigned_cashier_id).toBeNull();
    expect(await events('cashier.updated', cashier.code)).toEqual([
      {
        activity_type: 'pos',
        text: `Cashier ${cashier.code} updated`,
        payload: { cashierCode: cashier.code, change: 'disabled' },
      },
    ]);
    expect(await events('terminal.updated', terminal.code)).toEqual([
      {
        activity_type: null,
        text: null,
        payload: {
          terminalCode: terminal.code,
          changes: ['assigned_cashier'],
          assignedCashierCode: null,
          locked: false,
        },
      },
    ]);

    const back = UpdateEmployeeResponse.parse(
      (await patch(employee.code, { status: 'active' }, version)).json(),
    );
    expect(back.cashierDisabled).toBe(false);
    expect(back.employee.posLogin?.active).toBe(false);
  });

  it('writes nothing when every sent value is already saved', async () => {
    const employee = await createEmployee(tdb.db);
    const { version } = await detail(employee.code);

    const res = await patch(employee.code, { designation: 'Store manager' }, version);

    expect(res.statusCode).toBe(200);
    expect(await events('staff.changed', employee.code)).toEqual([]);
    expect(await audits('employee.update', employee.code)).toEqual([]);
  });

  it('is for the owner only', async () => {
    const employee = await createEmployee(tdb.db);
    const { version } = await detail(employee.code);
    const res = await patch(
      employee.code,
      { designation: 'Packer' },
      version,
      await managerCookie(),
    );
    expect(res.statusCode).toBe(403);
  });
});
