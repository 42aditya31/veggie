import {
  CreateManagerResponse,
  PERMISSIONS,
  PermissionMatrixResponse,
  ResetManagerPinResponse,
} from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import argon2 from 'argon2';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ROLE_PERMISSIONS } from '@/shared/permissions';

import { latestAuditId } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createEmployee } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, LOGIN_URL, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const BASE = '/api/admin/v1';
const OWNER_PIN = '482913';

let tdb: TestDb;
let auditStart = 0;
let app: FastifyInstance;
let owner: { id: number; mobile: string };
let ownerCookie: string;

beforeEach(async () => {
  tdb = await openTestDb();
  auditStart = await latestAuditId(tdb.db);
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-01T08:00:00.000Z') });
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OWNER_PIN });
  ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const post = (url: string, payload?: object, cookie = ownerCookie) =>
  app.inject({
    method: 'POST',
    url: `${BASE}${url}`,
    headers: { ...CLIENT_HEADERS, cookie },
    ...(payload ? { payload } : {}),
  });
const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });
const signIn = (mobile: string, pin: string) =>
  app.inject({ method: 'POST', url: LOGIN_URL, headers: CLIENT_HEADERS, payload: { mobile, pin } });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const audits = (action: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['actor_type', 'actor_id', 'entity_type', 'entity_id', 'after'])
    .where('id', '>', auditStart)
    .where('action', '=', action)
    .execute();
const userRow = (id: number) =>
  tdb.db
    .selectFrom('platform.admin_users')
    .select(['role', 'active', 'pin_hash', 'employee_id', 'failed_attempts', 'locked_until'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();

describe('GET /permissions/matrix (04 #83)', () => {
  it('shows the enforced map, in the order of 02 §7.1', async () => {
    const res = await get('/permissions/matrix');

    expect(res.statusCode).toBe(200);
    const matrix = PermissionMatrixResponse.parse(res.json());
    expect(matrix.roles).toEqual(['owner', 'manager']);
    expect(matrix.permissions).toEqual(
      PERMISSIONS.map((key) => ({
        key,
        owner: ROLE_PERMISSIONS.owner.has(key),
        manager: ROLE_PERMISSIONS.manager.has(key),
      })),
    );
  });

  it('is for the owner only', async () => {
    const manager = await createAdminUser(tdb.db);
    const res = await get('/permissions/matrix', await loginCookie(app, manager.mobile));
    expect(res.statusCode).toBe(403);
  });
});

describe('POST /admin-users (04 #84)', () => {
  it('creates a Manager login and shows its 6-digit PIN once', async () => {
    const res = await post('/admin-users', { name: ' Sunita Rao ', mobile: '+91 60000 22331' });

    expect(res.statusCode).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const { user, pin } = CreateManagerResponse.parse(res.json());
    expect(user).toEqual({
      id: user.id,
      name: 'Sunita Rao',
      role: 'manager',
      mobile: '6000022331',
      active: true,
      employeeCode: null,
    });
    const stored = await userRow(user.id);
    expect(stored).toMatchObject({ role: 'manager', active: true, employee_id: null });
    expect(await argon2.verify(stored.pin_hash, pin)).toBe(true);
    expect(await audits('admin_user.create')).toEqual([
      {
        actor_type: 'admin_user',
        actor_id: owner.id,
        entity_type: 'admin_user',
        entity_id: String(user.id),
        after: { name: 'Sunita Rao', role: 'manager', employeeCode: null },
      },
    ]);
    // The new Manager signs in with that mobile number and PIN.
    expect((await signIn('6000022331', pin)).statusCode).toBe(200);
  });

  it('links an active employee from the staff list', async () => {
    const employee = await createEmployee(tdb.db, { name: 'Sunita Rao' });

    const res = await post('/admin-users', {
      name: 'Sunita Rao',
      mobile: employee.mobile,
      employeeCode: employee.code,
    });

    expect(res.statusCode).toBe(201);
    const { user } = CreateManagerResponse.parse(res.json());
    expect(user.employeeCode).toBe(employee.code);
    expect((await userRow(user.id)).employee_id).toBe(employee.id);
  });

  it.each([
    [{ name: '', mobile: '6000022331' }, 'Enter the full name.'],
    [{ name: 'Sunita Rao', mobile: '022331' }, 'Enter a 10-digit mobile number.'],
  ])('answers %j with the form copy', async (body, message) => {
    const res = await post('/admin-users', body);
    expect(res.statusCode).toBe(400);
    expect(errorOf(res).message).toBe(message);
  });

  it('refuses a mobile number that already has a back-office login', async () => {
    const res = await post('/admin-users', { name: 'Sunita Rao', mobile: owner.mobile });
    expect(res.statusCode).toBe(409);
    expect(errorOf(res)).toMatchObject({
      code: 'DUPLICATE_ADMIN_MOBILE',
      message: 'This mobile number already has a back-office login.',
    });
  });

  it('refuses an inactive employee, one who already has a login, and an unknown one', async () => {
    const inactive = await createEmployee(tdb.db, { active: false });
    const linked = await createEmployee(tdb.db);
    expect(
      (
        await post('/admin-users', {
          name: 'A Manager',
          mobile: '6000033333',
          employeeCode: linked.code,
        })
      ).statusCode,
    ).toBe(201);

    const refusedInactive = await post('/admin-users', {
      name: 'B Manager',
      mobile: '6000044444',
      employeeCode: inactive.code,
    });
    expect(refusedInactive.statusCode).toBe(422);
    expect(errorOf(refusedInactive)).toMatchObject({
      code: 'EMPLOYEE_INACTIVE',
      message: 'This employee is inactive.',
    });

    const refusedLinked = await post('/admin-users', {
      name: 'C Manager',
      mobile: '6000055555',
      employeeCode: linked.code,
    });
    expect(refusedLinked.statusCode).toBe(409);
    expect(errorOf(refusedLinked)).toMatchObject({
      code: 'EMPLOYEE_ALREADY_HAS_LOGIN',
      message: 'This employee already has a back-office login.',
    });

    const unknown = await post('/admin-users', {
      name: 'D Manager',
      mobile: '6000066666',
      employeeCode: 'EMP-404',
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('is for the owner only', async () => {
    const manager = await createAdminUser(tdb.db);
    const res = await post(
      '/admin-users',
      { name: 'Sunita Rao', mobile: '6000022331' },
      await loginCookie(app, manager.mobile),
    );
    expect(res.statusCode).toBe(403);
  });

  it('allows 10 PIN-issuing requests a minute per user (04 §E.8)', async () => {
    for (let i = 0; i < 10; i += 1) {
      expect((await post('/admin-users', { name: '', mobile: '1' })).statusCode).toBe(400);
    }
    expect(
      (await post('/admin-users', { name: 'Sunita Rao', mobile: '6000022331' })).statusCode,
    ).toBe(429);
  });
});

describe('POST /admin-users/{id}/pin-reset (04 #85)', () => {
  it("gives a Manager a new PIN, clears the lock and ends the Manager's sessions", async () => {
    const manager = await createAdminUser(tdb.db, { pin: '111111' });
    const managerCookie = await loginCookie(app, manager.mobile, '111111');
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ failed_attempts: 4, locked_until: new Date('2026-12-01T08:10:00.000Z') })
      .where('id', '=', manager.id)
      .execute();

    const res = await post(`/admin-users/${String(manager.id)}/pin-reset`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { id, pin } = ResetManagerPinResponse.parse(res.json());
    expect(id).toBe(manager.id);
    expect(await userRow(manager.id)).toMatchObject({ failed_attempts: 0, locked_until: null });
    expect((await get('/auth/me', managerCookie)).statusCode).toBe(401);
    expect((await signIn(manager.mobile, '111111')).statusCode).toBe(401);
    expect((await signIn(manager.mobile, pin)).statusCode).toBe(200);
    expect(await audits('admin_user.reset_pin')).toMatchObject([
      { actor_type: 'admin_user', actor_id: owner.id, entity_id: String(manager.id), after: null },
    ]);
  });

  it("refuses the owner's own PIN: that is the server command", async () => {
    const res = await post(`/admin-users/${String(owner.id)}/pin-reset`);
    expect(res.statusCode).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Use the server command to reset the owner PIN.',
    });
  });

  it('answers 404 for an unknown login', async () => {
    expect((await post('/admin-users/999999/pin-reset')).statusCode).toBe(404);
  });
});

describe('POST /admin-users/{id}/deactivate (04 #86)', () => {
  it('deactivates a Manager and ends their sessions; a second call changes nothing', async () => {
    const manager = await createAdminUser(tdb.db, { pin: '111111' });
    const managerCookie = await loginCookie(app, manager.mobile, '111111');

    const res = await post(`/admin-users/${String(manager.id)}/deactivate`);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: manager.id, active: false });
    expect((await userRow(manager.id)).active).toBe(false);
    expect((await get('/auth/me', managerCookie)).statusCode).toBe(401);
    expect((await signIn(manager.mobile, '111111')).statusCode).toBe(401);

    const again = await post(`/admin-users/${String(manager.id)}/deactivate`);
    expect(again.statusCode).toBe(200);
    expect(await audits('admin_user.deactivate')).toHaveLength(1);
  });

  it('refuses the owner account', async () => {
    const res = await post(`/admin-users/${String(owner.id)}/deactivate`);
    expect(res.statusCode).toBe(422);
    expect(errorOf(res)).toMatchObject({
      code: 'CANNOT_DEACTIVATE_OWNER',
      message: 'The owner account can’t be deactivated.',
    });
  });

  it('answers 404 for an unknown login', async () => {
    expect((await post('/admin-users/999999/deactivate')).statusCode).toBe(404);
  });
});
