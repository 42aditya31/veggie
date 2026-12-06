import { StaffOverviewResponse } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  createEmployee,
  createTerminal,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { signIn } from '../../../test/helpers/pos-factories';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

// The staff cards (04 §C.14 #82): back-office logins and counter staff, from real rows.

let tdb: TestDb;
let app: FastifyInstance;

beforeEach(async () => {
  tdb = await openTestDb({ withPos: true });
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

describe('GET /staff/overview (04 #82)', () => {
  it('shows logins with their last use, and active cashiers with the counter they bill on', async () => {
    const db = tdb.db;
    const owner = await createAdminUser(db, { role: 'owner' });
    const cookie = await loginCookie(app, owner.mobile);
    const employee = await createEmployee(db);
    const manager = await createAdminUser(db, { role: 'manager', employeeId: employee.id });
    const billing = await createCashier(db, { pin: '1111', name: 'Ramesh Patel' });
    const idle = await createCashier(db, { pin: '2222', name: 'Pooja Sharma' });
    const gone = await createCashier(db, { pin: '3333', active: false });
    const counter = await createTerminal(db);
    await signIn(tdb, counter.id, billing.id, new Date('2026-12-02T03:00:00Z'));

    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/staff/overview',
      headers: { ...CLIENT_HEADERS, cookie },
    });

    expect(res.statusCode).toBe(200);
    const overview = StaffOverviewResponse.parse(res.json());
    const ownerCard = overview.backOffice.find((u) => u.id === owner.id);
    expect(overview.backOffice[0]?.role).toBe('owner');
    expect(ownerCard).toMatchObject({ role: 'owner', active: true, employeeCode: null });
    expect(ownerCard?.lastSeenAt).not.toBeNull();
    expect(overview.backOffice.find((u) => u.id === manager.id)).toMatchObject({
      role: 'manager',
      employeeCode: employee.code,
      lastSeenAt: null,
    });
    const codes = await db
      .selectFrom('staff.cashiers')
      .select(['id', 'code'])
      .where('id', 'in', [billing.id, idle.id, gone.id])
      .execute();
    const codeOf = (id: number) => codes.find((c) => c.id === id)?.code;
    const terminal = await db
      .selectFrom('staff.terminals')
      .select(['code', 'name'])
      .where('id', '=', counter.id)
      .executeTakeFirstOrThrow();
    expect(overview.counter).toEqual([
      {
        cashierCode: codeOf(billing.id),
        name: 'Ramesh Patel',
        role: 'cashier',
        active: true,
        billing: {
          terminalCode: terminal.code,
          terminalName: terminal.name,
          since: '2026-12-02T03:00:00.000Z',
        },
      },
      {
        cashierCode: codeOf(idle.id),
        name: 'Pooja Sharma',
        role: 'cashier',
        active: true,
        billing: null,
      },
    ]);
  });
});
