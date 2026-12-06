import {
  CashierRow,
  CashiersResponse,
  CreateCashierResponse,
  EnableCashierResponse,
  TerminalConflictDetails,
  TerminalRow,
  TerminalsResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPinService } from '@/shared/pin';

import { latestAuditId } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createEmployee,
  createTerminal,
  setStoreSettings,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// Counters and cashiers without POS activity (04 #68–#74, #76–#80). Live status, sessions
// and today's bills are in test/integration/pos-live.test.ts, which can write POS rows.

let tdb: TestDb;
let app: FastifyInstance;
let cookie: string;
let auditStart = 0;
let seqStart = 0;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  cookie = await loginCookie(app, (await createAdminUser(tdb.db)).mobile); // a Manager: C8
  await setStoreSettings(tdb.db, { approvalPin: '9090' });
  auditStart = await latestAuditId(tdb.db);
  const last = await tdb.db
    .selectFrom('platform.app_events')
    .select((eb) => eb.fn.max('seq').as('seq'))
    .executeTakeFirst();
  seqStart = last?.seq ?? 0;
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const send = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  url: string,
  body?: Record<string, unknown>,
  ifMatch?: number,
) =>
  app.inject({
    method,
    url: `/api/admin/v1${url}`,
    headers: {
      ...CLIENT_HEADERS,
      cookie,
      ...(ifMatch === undefined ? {} : { 'if-match': `"${String(ifMatch)}"` }),
    },
    ...(body === undefined ? {} : { payload: body }),
  });

const events = () =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['type', 'entity_id', 'activity_type', 'text', 'payload'])
    .where('seq', '>', seqStart)
    .orderBy('seq')
    .execute();
const audits = () =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['action', 'entity_id', 'before', 'after'])
    .where('id', '>', auditStart)
    .where((eb) => eb.or([eb('action', 'like', 'terminal.%'), eb('action', 'like', 'cashier.%')]))
    .orderBy('id')
    .execute();
const terminalOf = (code: string) =>
  tdb.db
    .selectFrom('staff.terminals')
    .select(['assigned_cashier_id', 'locked', 'session_epoch', 'device_epoch'])
    .where('code', '=', code)
    .executeTakeFirstOrThrow();

describe('POST /terminals (04 #69)', () => {
  it('adds a counter with the design defaults, an event and an audit row', async () => {
    const res = await send('POST', '/terminals', { name: '  Counter 9 ' });

    expect(res.statusCode).toBe(201);
    const row = TerminalRow.parse(res.json());
    expect(row).toMatchObject({
      name: 'Counter 9',
      location: 'Not set',
      deviceLabel: 'Not paired yet',
      printerWidthMm: 80,
      locked: false,
      status: 'offline',
      paired: false,
      assignedCashier: null,
      signedIn: null,
      billsToday: 0,
      hasActivePairingCode: false,
    });
    expect(row.code).toMatch(/^POS-\d{2}$/);
    expect(res.headers.etag).toBe(`"${String(row.version)}"`);
    expect(await events()).toEqual([
      {
        type: 'terminal.updated',
        entity_id: row.code,
        activity_type: 'pos',
        text: 'Terminal Counter 9 added',
        payload: {
          terminalCode: row.code,
          changes: ['created'],
          assignedCashierCode: null,
          locked: false,
        },
      },
    ]);
    expect(await audits()).toEqual([
      {
        action: 'terminal.create',
        entity_id: row.code,
        before: null,
        after: { name: 'Counter 9', location: 'Not set', deviceLabel: 'Not paired yet' },
      },
    ]);
  });

  it('refuses a name another counter has, in any case, and a missing name', async () => {
    const existing = await createTerminal(tdb.db);

    const dup = await send('POST', '/terminals', { name: existing.name.toUpperCase() });
    const empty = await send('POST', '/terminals', { name: '' });

    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({
      error: {
        code: 'DUPLICATE_TERMINAL_NAME',
        message: 'A counter with this name already exists.',
      },
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toMatchObject({
      error: { details: { fieldErrors: { name: 'Name the counter.' } } },
    });
    expect(await events()).toEqual([]);
  });
});

describe('PATCH /terminals/{code} (04 #70)', () => {
  it('needs If-Match, answers 412 with the counter when stale, and saves the fields sent', async () => {
    const t = await createTerminal(tdb.db);
    const version = t.updated_at.getTime();

    const missing = await send('PATCH', `/terminals/${t.code}`, { location: 'Back door' });
    const stale = await send(
      'PATCH',
      `/terminals/${t.code}`,
      { location: 'Back door' },
      version - 1,
    );
    const saved = await send(
      'PATCH',
      `/terminals/${t.code}`,
      { location: 'Back door', printerWidthMm: 58 },
      version,
    );

    expect(missing.statusCode).toBe(400);
    expect(stale.statusCode).toBe(412);
    const conflict = ErrorEnvelope.parse(stale.json()).error.details;
    expect(TerminalConflictDetails.parse(conflict).current.code).toBe(t.code);
    expect(saved.statusCode).toBe(200);
    expect(TerminalRow.parse(saved.json())).toMatchObject({
      name: t.name,
      location: 'Back door',
      printerWidthMm: 58,
    });
    expect(await events()).toMatchObject([
      { text: `${t.name} updated`, payload: { changes: ['details'] } },
    ]);
    expect(await audits()).toEqual([
      {
        action: 'terminal.update',
        entity_id: t.code,
        before: { location: 'Not set', printer_width_mm: 80 },
        after: { location: 'Back door', printer_width_mm: 58 },
      },
    ]);
  });

  it('writes nothing without a change, and refuses another counter name', async () => {
    const a = await createTerminal(tdb.db);
    const b = await createTerminal(tdb.db);

    const same = await send(
      'PATCH',
      `/terminals/${a.code}`,
      { name: a.name },
      a.updated_at.getTime(),
    );
    const dup = await send(
      'PATCH',
      `/terminals/${a.code}`,
      { name: b.name },
      a.updated_at.getTime(),
    );
    const unknown = await send('PATCH', '/terminals/POS-99', { name: 'X' }, 1);

    expect(same.statusCode).toBe(200);
    expect(dup.statusCode).toBe(409);
    expect(unknown.statusCode).toBe(404);
    expect(await events()).toEqual([]);
  });
});

describe('PUT /terminals/{code}/assigned-cashier (04 #71)', () => {
  it('moves the cashier from their other counter, which gets no feed line', async () => {
    const cashier = await createCashier(tdb.db, { pin: '1111' });
    const from = await createTerminal(tdb.db, { assignedCashierId: cashier.id });
    const to = await createTerminal(tdb.db);

    const res = await send('PUT', `/terminals/${to.code}/assigned-cashier`, {
      cashierCode: cashier.code,
    });

    expect(res.statusCode).toBe(200);
    expect(TerminalRow.parse(res.json()).assignedCashier?.code).toBe(cashier.code);
    expect((await terminalOf(from.code)).assigned_cashier_id).toBeNull();
    expect((await terminalOf(to.code)).assigned_cashier_id).toBe(cashier.id);
    expect(await events()).toEqual([
      {
        type: 'terminal.updated',
        entity_id: from.code,
        activity_type: null,
        text: null,
        payload: {
          terminalCode: from.code,
          changes: ['assigned_cashier'],
          assignedCashierCode: null,
          locked: false,
        },
      },
      {
        type: 'terminal.updated',
        entity_id: to.code,
        activity_type: 'pos',
        text: `${to.name} updated`,
        payload: {
          terminalCode: to.code,
          changes: ['assigned_cashier'],
          assignedCashierCode: cashier.code,
          locked: false,
        },
      },
    ]);
    expect(await audits()).toEqual([
      {
        action: 'terminal.assign',
        entity_id: to.code,
        before: { cashierCode: null },
        after: { cashierCode: cashier.code },
      },
    ]);
  });

  it('assigning the same cashier again writes nothing', async () => {
    const cashier = await createCashier(tdb.db, { pin: '1112' });
    const t = await createTerminal(tdb.db, { assignedCashierId: cashier.id });

    const res = await send('PUT', `/terminals/${t.code}/assigned-cashier`, {
      cashierCode: cashier.code,
    });

    expect(res.statusCode).toBe(200);
    expect(await events()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('"— No cashier —" clears the counter and ends its session', async () => {
    const cashier = await createCashier(tdb.db, { pin: '1113' });
    const t = await createTerminal(tdb.db, { assignedCashierId: cashier.id });

    const res = await send('PUT', `/terminals/${t.code}/assigned-cashier`, { cashierCode: null });

    expect(res.statusCode).toBe(200);
    expect(await terminalOf(t.code)).toMatchObject({ assigned_cashier_id: null, session_epoch: 1 });
    expect(await events()).toMatchObject([
      { text: `${t.name} updated`, payload: { changes: ['assigned_cashier', 'session_epoch'] } },
    ]);
  });

  it('refuses a disabled or unknown cashier, and an unknown counter', async () => {
    const disabled = await createCashier(tdb.db, { pin: '1114', active: false });
    const active = await createCashier(tdb.db, { pin: '1115' });
    const t = await createTerminal(tdb.db);

    for (const cashierCode of [disabled.code, 'CSH-404']) {
      const res = await send('PUT', `/terminals/${t.code}/assigned-cashier`, { cashierCode });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({
        error: { details: { fieldErrors: { cashierCode: 'Pick an active cashier.' } } },
      });
    }
    const unknown = await send('PUT', '/terminals/POS-99/assigned-cashier', {
      cashierCode: active.code,
    });
    expect(unknown.statusCode).toBe(404);
  });
});

describe('lock, unlock, sign out and unpair (04 #72–#74, #76)', () => {
  it('locks and unlocks once each; a repeat writes nothing; the assignment stays', async () => {
    const cashier = await createCashier(tdb.db, { pin: '2221' });
    const t = await createTerminal(tdb.db, { assignedCashierId: cashier.id });

    const locked = await send('POST', `/terminals/${t.code}/lock`);
    await send('POST', `/terminals/${t.code}/lock`);
    const unlocked = await send('POST', `/terminals/${t.code}/unlock`);
    await send('POST', `/terminals/${t.code}/unlock`);

    expect(TerminalRow.parse(locked.json())).toMatchObject({ locked: true, status: 'locked' });
    expect(TerminalRow.parse(unlocked.json()).locked).toBe(false);
    expect((await terminalOf(t.code)).assigned_cashier_id).toBe(cashier.id);
    expect((await events()).map((e) => e.payload)).toEqual([
      {
        terminalCode: t.code,
        changes: ['locked'],
        assignedCashierCode: cashier.code,
        locked: true,
      },
      {
        terminalCode: t.code,
        changes: ['locked'],
        assignedCashierCode: cashier.code,
        locked: false,
      },
    ]);
    expect((await audits()).map((a) => a.action)).toEqual(['terminal.lock', 'terminal.unlock']);
  });

  it('signs out: the epoch rises and the cashier is cleared; no session means no feed line', async () => {
    const cashier = await createCashier(tdb.db, { pin: '2222' });
    const t = await createTerminal(tdb.db, { assignedCashierId: cashier.id });

    const res = await send('POST', `/terminals/${t.code}/sign-out`);

    expect(res.statusCode).toBe(200);
    expect(await terminalOf(t.code)).toMatchObject({ assigned_cashier_id: null, session_epoch: 1 });
    expect(await events()).toMatchObject([
      { text: null, payload: { changes: ['session_epoch'], assignedCashierCode: null } },
    ]);
    expect(await audits()).toEqual([
      {
        action: 'terminal.sign_out',
        entity_id: t.code,
        before: { cashierCode: cashier.code },
        after: null,
      },
    ]);
  });

  it('unpairs: the device epoch rises and a live pairing code ends', async () => {
    const t = await createTerminal(tdb.db);
    await send('POST', `/terminals/${t.code}/pairing-codes`);
    const list = TerminalsResponse.parse((await send('GET', '/terminals')).json());
    const before = list.items.find((row) => row.code === t.code);

    const res = await send('POST', `/terminals/${t.code}/unpair`);

    expect(before?.hasActivePairingCode).toBe(true);
    expect(TerminalRow.parse(res.json()).hasActivePairingCode).toBe(false);
    expect((await terminalOf(t.code)).device_epoch).toBe(1);
    expect((await events()).at(-1)).toMatchObject({
      text: `${t.name} updated`,
      payload: { changes: ['device_epoch'] },
    });
    expect((await send('POST', '/terminals/POS-99/unpair')).statusCode).toBe(404);
  });
});

describe('GET /terminals (04 #68)', () => {
  it('lists every counter by code with the KPI cards and the next code', async () => {
    const a = await createTerminal(tdb.db);
    await send('POST', `/terminals/${a.code}/lock`);

    const body = TerminalsResponse.parse((await send('GET', '/terminals')).json());

    expect(body.items.map((t) => t.code)).toEqual([...body.items.map((t) => t.code)].sort());
    expect(body.items.find((t) => t.code === a.code)?.status).toBe('locked');
    expect(body.summary).toMatchObject({
      terminalsTotal: body.items.length,
      onlineUnlocked: 0,
      billingNow: 0,
      billEditsToday: 0,
      refundedTodayPaise: 0,
    });
    expect(body.summary.nextTerminalCode).toMatch(/^POS-\d{2}$/);
  });
});

describe('POST /cashiers (04 #78)', () => {
  const pins = createPinService();
  const hashOf = (code: string) =>
    tdb.db
      .selectFrom('staff.cashiers')
      .select(['pin_hash', 'short_name', 'mobile', 'employee_id', 'credential_version'])
      .where('code', '=', code)
      .executeTakeFirstOrThrow();

  it('keeps the chosen PIN as a hash and shows it once', async () => {
    const res = await send('POST', '/cashiers', {
      name: 'Ravi Kumar',
      pin: '4827',
      role: 'cashier',
    });

    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = CreateCashierResponse.parse(res.json());
    expect(body.pin).toBe('4827');
    expect(body.cashier).toMatchObject({
      name: 'Ravi Kumar',
      shortName: 'Ravi',
      role: 'cashier',
      active: true,
      employee: null,
      assignedTerminal: null,
      today: { bills: 0, salesPaise: 0, averageBillPaise: null, edits: 0, refundedPaise: 0 },
    });
    const row = await hashOf(body.cashier.code);
    expect(await pins.verify(row.pin_hash, '4827')).toBe(true);
    expect(row).toMatchObject({ mobile: null, employee_id: null, credential_version: 1 });
    expect(await events()).toMatchObject([
      {
        type: 'cashier.updated',
        text: 'Cashier Ravi Kumar created',
        payload: { cashierCode: body.cashier.code, change: 'created' },
      },
    ]);
    const [audit] = await audits();
    expect(audit?.action).toBe('cashier.create');
    expect(JSON.stringify(await events())).not.toContain('4827');
    expect(JSON.stringify(audit)).not.toContain('4827');
  });

  it('draws a free PIN when none is sent', async () => {
    const body = CreateCashierResponse.parse(
      (await send('POST', '/cashiers', { name: 'Asha', role: 'manager' })).json(),
    );

    expect(body.pin).toMatch(/^\d{4}$/);
    expect(body.pin).not.toBe('9090');
  });

  it('refuses a PIN an active cashier or the approval PIN has, without saying which', async () => {
    await createCashier(tdb.db, { pin: '3131' });
    await createCashier(tdb.db, { pin: '3232', active: false });

    const taken = await send('POST', '/cashiers', { name: 'A', pin: '3131', role: 'cashier' });
    const approval = await send('POST', '/cashiers', { name: 'B', pin: '9090', role: 'cashier' });
    const fromDisabled = await send('POST', '/cashiers', {
      name: 'C',
      pin: '3232',
      role: 'cashier',
    });

    for (const res of [taken, approval]) {
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        error: {
          code: 'DUPLICATE_CASHIER_PIN',
          message: 'Pick a different PIN. Another cashier uses it.',
        },
      });
    }
    expect(fromDisabled.statusCode).toBe(201); // a disabled cashier's PIN is free (E.6)
  });

  it('uses the product messages in order: name, PIN, then a taken name', async () => {
    const existing = await createCashier(tdb.db, { pin: '4141', name: 'Meena Patel' });

    const noName = await send('POST', '/cashiers', { role: 'cashier', pin: '12' });
    const dupName = await send('POST', '/cashiers', { name: 'meena patel', role: 'cashier' });

    expect(noName.json()).toMatchObject({
      error: {
        code: 'VALIDATION_FAILED',
        details: {
          fieldErrors: {
            name: 'Enter a name or link an employee.',
            pin: 'PIN must be 4 digits.',
          },
        },
      },
    });
    expect(dupName.statusCode).toBe(409);
    expect(dupName.json()).toMatchObject({
      error: {
        code: 'DUPLICATE_CASHIER_NAME',
        message: 'An active cashier with this name already exists.',
      },
    });
    expect(existing.code).toBeDefined();
  });

  it('links an active employee: their name, first word and mobile', async () => {
    const employee = await createEmployee(tdb.db, { name: 'Sunil Verma' });

    const body = CreateCashierResponse.parse(
      (await send('POST', '/cashiers', { employeeCode: employee.code, role: 'cashier' })).json(),
    );

    expect(body.cashier).toMatchObject({
      name: 'Sunil Verma',
      shortName: 'Sunil',
      employee: { code: employee.code },
    });
    expect(await hashOf(body.cashier.code)).toMatchObject({
      employee_id: employee.id,
      mobile: employee.mobile,
    });
  });

  it('refuses an unknown, inactive or already linked employee', async () => {
    const inactive = await createEmployee(tdb.db, { active: false });
    const linked = await createEmployee(tdb.db);
    await createCashier(tdb.db, { pin: '5151', employeeId: linked.id });

    const unknown = await send('POST', '/cashiers', { employeeCode: 'EMP-404', role: 'cashier' });
    const off = await send('POST', '/cashiers', { employeeCode: inactive.code, role: 'cashier' });
    const twice = await send('POST', '/cashiers', { employeeCode: linked.code, role: 'cashier' });

    expect(unknown.statusCode).toBe(404);
    expect(off.json()).toMatchObject({ error: { code: 'EMPLOYEE_INACTIVE' } });
    expect(twice.json()).toMatchObject({
      error: {
        code: 'EMPLOYEE_ALREADY_HAS_LOGIN',
        message: 'This employee already has a POS login.',
      },
    });
    expect(await events()).toEqual([]);
  });

  it('assigns the chosen counter, but not a locked one', async () => {
    const free = await createTerminal(tdb.db);
    const locked = await createTerminal(tdb.db);
    await send('POST', `/terminals/${locked.code}/lock`);

    const ok = await send('POST', '/cashiers', {
      name: 'Kiran',
      role: 'cashier',
      terminalCode: free.code,
    });
    const refused = await send('POST', '/cashiers', {
      name: 'Lata',
      role: 'cashier',
      terminalCode: locked.code,
    });

    const body = CreateCashierResponse.parse(ok.json());
    expect(body.cashier.assignedTerminal).toEqual({ code: free.code, name: free.name });
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({
      error: {
        code: 'ASSIGN_TERMINAL_LOCKED',
        message: 'This counter is locked. Unlock it first.',
      },
    });
    // The refused cashier was rolled back with everything else.
    const names = (await tdb.db.selectFrom('staff.cashiers').select('name').execute()).map(
      (c) => c.name,
    );
    expect(names).toContain('Kiran');
    expect(names).not.toContain('Lata');
  });
});

describe('POST /cashiers/{code}/disable (04 #80) and GET /cashiers (#77)', () => {
  it('switches the cashier off and clears their counter; a repeat writes nothing', async () => {
    const cashier = await createCashier(tdb.db, { pin: '6161' });
    const t = await createTerminal(tdb.db, { assignedCashierId: cashier.id });

    const res = await send('POST', `/cashiers/${cashier.code}/disable`);
    await send('POST', `/cashiers/${cashier.code}/disable`);

    expect(CashierRow.parse(res.json())).toMatchObject({ active: false, assignedTerminal: null });
    expect((await terminalOf(t.code)).assigned_cashier_id).toBeNull();
    expect(await events()).toMatchObject([
      { type: 'cashier.updated', payload: { cashierCode: cashier.code, change: 'disabled' } },
      { type: 'terminal.updated', text: null, payload: { changes: ['assigned_cashier'] } },
    ]);
    expect((await audits()).map((a) => a.action)).toEqual(['cashier.disable']);
    expect((await send('POST', '/cashiers/CSH-404/disable')).statusCode).toBe(404);
  });

  it('lists every cashier, disabled ones too, with the card counts and no PIN', async () => {
    const on = await createCashier(tdb.db, { pin: '7171' });
    const off = await createCashier(tdb.db, { pin: '7272', active: false });

    const res = await send('GET', '/cashiers');
    const body = CashiersResponse.parse(res.json());

    const codes = body.items.map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining([on.code, off.code]));
    expect(body.summary.active).toBe(body.items.filter((c) => c.active).length);
    expect(body.summary.disabled).toBe(body.items.filter((c) => !c.active).length);
    expect(body.summary.onDuty).toBe(0);
    expect(body.summary.nextCashierCode).toMatch(/^CSH-\d{3}$/);
    expect(res.body).not.toMatch(/pin|\$argon2/i);
  });
});

describe('POST /cashiers/{code}/enable (04 #79, AB-OQ-19 decision: a new PIN)', () => {
  const pins = createPinService();

  it('turns the cashier on with a new PIN, shown once, unique at the counter', async () => {
    const cashier = await createCashier(tdb.db, { pin: '9090', active: false }); // = approval PIN

    const res = await send('POST', `/cashiers/${cashier.code}/enable`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = EnableCashierResponse.parse(res.json());
    expect(body.cashier.active).toBe(true);
    expect(body.pin).toMatch(/^\d{4}$/);
    expect(body.pin).not.toBe('9090');
    const row = await tdb.db
      .selectFrom('staff.cashiers')
      .select(['pin_hash', 'credential_version', 'active'])
      .where('id', '=', cashier.id)
      .executeTakeFirstOrThrow();
    expect(await pins.verify(row.pin_hash, body.pin ?? '')).toBe(true);
    expect(row).toMatchObject({ active: true, credential_version: 2 });
    expect(await events()).toMatchObject([
      {
        type: 'cashier.updated',
        text: `Cashier ${cashier.code} updated`,
        payload: { cashierCode: cashier.code, change: 'enabled' },
      },
    ]);
    expect((await audits()).map((a) => a.action)).toEqual(['cashier.enable']);
    expect(JSON.stringify(await audits())).not.toContain(body.pin ?? '');
  });

  it('an active cashier comes back without a PIN and nothing is written', async () => {
    const cashier = await createCashier(tdb.db, { pin: '8181' });

    const body = EnableCashierResponse.parse(
      (await send('POST', `/cashiers/${cashier.code}/enable`)).json(),
    );

    expect(body.pin).toBeUndefined();
    expect(await events()).toEqual([]);
  });

  it('refuses when the employee left or an active cashier has the name; 404 when unknown', async () => {
    const left = await createEmployee(tdb.db, { active: false });
    const offEmployee = await createCashier(tdb.db, {
      pin: '8282',
      active: false,
      employeeId: left.id,
    });
    await createCashier(tdb.db, { pin: '8383', name: 'Same Name' });
    const sameName = await createCashier(tdb.db, { pin: '8484', name: 'Same Name', active: false });

    const inactive = await send('POST', `/cashiers/${offEmployee.code}/enable`);
    const taken = await send('POST', `/cashiers/${sameName.code}/enable`);

    expect(inactive.json()).toMatchObject({
      error: { code: 'EMPLOYEE_INACTIVE', message: 'This employee is inactive.' },
    });
    expect(taken.json()).toMatchObject({ error: { code: 'DUPLICATE_CASHIER_NAME' } });
    expect((await send('POST', '/cashiers/CSH-404/enable')).statusCode).toBe(404);
    expect(await events()).toEqual([]);
  });
});
