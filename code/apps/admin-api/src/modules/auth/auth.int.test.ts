import { LockedDetails, MeResponse, PERMISSIONS } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import argon2 from 'argon2';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { latestAuditId } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser } from '../../../test/helpers/factories';
import { fixedClock, type TestClock } from '../../../test/helpers/fixed-clock';
import { captureLogs, type LogCapture } from '../../../test/helpers/log-capture';
import { CLIENT_HEADERS, LOGIN_URL, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const ME_URL = '/api/admin/v1/auth/me';
const LOGOUT_URL = '/api/admin/v1/auth/logout';
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

let tdb: TestDb;
let auditStart = 0;
let clock: TestClock;
let app: FastifyInstance;

beforeEach(async () => {
  tdb = await openTestDb();
  auditStart = await latestAuditId(tdb.db);
  clock = fixedClock('2026-11-30T08:00:00.000Z');
  app = await buildTestApp({ db: tdb.db, clock });
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const postLogin = (payload: object, headers: Record<string, string> = CLIENT_HEADERS) =>
  app.inject({ method: 'POST', url: LOGIN_URL, headers, payload });
const getMe = (cookie?: string) =>
  app.inject({ method: 'GET', url: ME_URL, headers: cookie ? { cookie } : {} });
const postLogout = (cookie?: string, headers: Record<string, string> = CLIENT_HEADERS) =>
  app.inject({
    method: 'POST',
    url: LOGOUT_URL,
    headers: cookie ? { ...headers, cookie } : headers,
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const sessionCookieOf = (res: LightMyRequestResponse) =>
  res.cookies.find((c) => c.name === 'vp_admin_sid');
/** Rebuilds the app with a logger whose lines the test can read. */
async function withLogCapture(): Promise<LogCapture> {
  const logs = captureLogs();
  await app.close();
  app = await buildTestApp({ db: tdb.db, clock, logger: logs.logger });
  return logs;
}
const auditActions = async (entityId: string) =>
  (
    await tdb.db
      .selectFrom('platform.audit_log')
      .select('action')
      .where('id', '>', auditStart)
      .where('entity_type', '=', 'admin_user')
      .where('entity_id', '=', entityId)
      .orderBy('id')
      .execute()
  ).map((r) => r.action);

describe('POST /auth/login (04 §C.1 #1, §E.1)', () => {
  it('signs in with mobile + PIN, sets the session cookie and audits the sign-in', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner', pin: '482913' });
    const typed = `+91 ${owner.mobile.slice(0, 5)} ${owner.mobile.slice(5)}`;

    const res = await postLogin({ mobile: typed, pin: '482913' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(MeResponse.parse(res.json())).toEqual({
      user: { id: owner.id, name: 'Anil Shah', role: 'owner', mobile: owner.mobile },
      permissions: [...PERMISSIONS],
      session: { expiresAt: '2026-12-07T08:00:00.000Z', idleTimeoutSeconds: 43_200 },
    });
    const cookie = sessionCookieOf(res);
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/api/admin',
      maxAge: 604_800,
    });
    const session = await tdb.db
      .selectFrom('platform.admin_sessions')
      .selectAll()
      .where('user_id', '=', owner.id)
      .executeTakeFirstOrThrow();
    expect(session.token_hash).toHaveLength(32); // HMAC-SHA256, never the token itself
    expect(session.token_hash.toString('base64url')).not.toBe(cookie?.value);
    expect(session.expires_at.toISOString()).toBe('2026-12-07T08:00:00.000Z');
    expect(await auditActions(String(owner.id))).toEqual(['auth.login_succeeded']);
  });

  it('gives a Manager the Manager permission set (no cost or profit)', async () => {
    const manager = await createAdminUser(tdb.db, { role: 'manager' });
    const res = await postLogin({ mobile: manager.mobile, pin: '123456' });
    const { permissions } = MeResponse.parse(res.json());
    expect(permissions).toHaveLength(17);
    expect(permissions).not.toContain('finance:view_cost_profit');
    expect(permissions).not.toContain('staff:manage');
    expect(permissions).toContain('pos_admin:manage');
  });

  it('returns the exact validation messages, mobile first', async () => {
    const bad = await postLogin({ mobile: '98200', pin: '12' });
    expect(bad.statusCode).toBe(400);
    expect(errorOf(bad)).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Enter a 10-digit mobile number.',
      details: {
        fieldErrors: { mobile: 'Enter a 10-digit mobile number.', pin: 'Enter your 6-digit PIN.' },
      },
    });
    const pinOnly = await postLogin({ mobile: '9820012345', pin: '1234' });
    expect(errorOf(pinOnly).message).toBe('Enter your 6-digit PIN.');
  });

  it('answers unknown mobile, inactive user and wrong PIN identically (401)', async () => {
    const inactive = await createAdminUser(tdb.db, { active: false });
    const manager = await createAdminUser(tdb.db);

    const responses = [
      await postLogin({ mobile: '6999999999', pin: '123456' }),
      await postLogin({ mobile: inactive.mobile, pin: '123456' }),
      await postLogin({ mobile: manager.mobile, pin: '654321' }),
    ];

    for (const res of responses) {
      expect(res.statusCode).toBe(401);
      expect(sessionCookieOf(res)).toBeUndefined();
      const { code, message } = errorOf(res);
      expect({ code, message }).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Wrong mobile number or PIN. Try again.',
      });
    }
    expect(await auditActions('unknown')).toEqual(['auth.login_failed']);
    expect(await auditActions(String(inactive.id))).toEqual(['auth.login_failed']);
    expect(await auditActions(String(manager.id))).toEqual(['auth.login_failed']);
  });

  it('locks sign-in for 15 minutes after 5 wrong PINs within 15 minutes (04 §E.3)', async () => {
    const logs = await withLogCapture();
    const manager = await createAdminUser(tdb.db, { pin: '111111' });
    const wrong = () => postLogin({ mobile: manager.mobile, pin: '999999' });

    for (let i = 0; i < 4; i += 1) {
      expect((await wrong()).statusCode).toBe(401);
      clock.advance(MINUTE);
    }
    const fifth = await wrong();
    expect(fifth.statusCode).toBe(423);
    const error = errorOf(fifth);
    expect(error).toMatchObject({
      code: 'LOCKED',
      message: 'Too many tries. Wait 15 minutes and try again.',
    });
    expect(LockedDetails.parse(error.details)).toEqual({ until: '2026-11-30T08:19:00.000Z' });

    // Even the right PIN is refused until the lock ends.
    expect((await postLogin({ mobile: manager.mobile, pin: '111111' })).statusCode).toBe(423);
    clock.set('2026-11-30T08:19:00.001Z');
    expect((await postLogin({ mobile: manager.mobile, pin: '111111' })).statusCode).toBe(200);
    expect(await auditActions(String(manager.id))).toEqual([
      ...Array<string>(5).fill('auth.login_failed'),
      'auth.locked',
      'auth.login_succeeded',
    ]);
    // 04 §F.6: the lockout is one warn line, by user id; never the mobile (§E.11).
    expect(logs.entries().filter((e) => e.msg === 'admin sign-in locked')).toMatchObject([
      { level: 40, userId: manager.id, until: '2026-11-30T08:19:00.000Z' },
    ]);
    expect(logs.text()).not.toContain(manager.mobile);
  });

  it('only counts failures within the last 15 minutes', async () => {
    const manager = await createAdminUser(tdb.db, { pin: '111111' });
    const wrong = () => postLogin({ mobile: manager.mobile, pin: '999999' });

    for (let i = 0; i < 4; i += 1) expect((await wrong()).statusCode).toBe(401);
    clock.advance(16 * MINUTE);
    for (let i = 0; i < 4; i += 1) expect((await wrong()).statusCode).toBe(401);
    expect((await wrong()).statusCode).toBe(423);
  });

  it('a successful sign-in resets the failure count', async () => {
    const manager = await createAdminUser(tdb.db, { pin: '111111' });
    const wrong = () => postLogin({ mobile: manager.mobile, pin: '999999' });

    for (let i = 0; i < 4; i += 1) await wrong();
    expect((await postLogin({ mobile: manager.mobile, pin: '111111' })).statusCode).toBe(200);
    for (let i = 0; i < 4; i += 1) expect((await wrong()).statusCode).toBe(401);
  });

  it('re-hashes a PIN stored with older Argon2 settings (04 §E.1)', async () => {
    const old = await argon2.hash('123456', {
      type: argon2.argon2id,
      memoryCost: 8192,
      timeCost: 1,
      parallelism: 1,
    });
    const manager = await createAdminUser(tdb.db, { pinHash: old });

    expect((await postLogin({ mobile: manager.mobile, pin: '123456' })).statusCode).toBe(200);
    const { pin_hash } = await tdb.db
      .selectFrom('platform.admin_users')
      .select('pin_hash')
      .where('id', '=', manager.id)
      .executeTakeFirstOrThrow();
    expect(pin_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await argon2.verify(pin_hash, '123456')).toBe(true);
  });

  it('rejects requests without the admin-web client header or from another origin (04 §E.4)', async () => {
    const manager = await createAdminUser(tdb.db);
    const body = { mobile: manager.mobile, pin: '123456' };

    for (const headers of [
      {},
      { 'x-vp-client': 'curl/8.0' },
      { ...CLIENT_HEADERS, origin: 'https://evil.example' },
    ]) {
      const res = await postLogin(body, headers);
      expect(res.statusCode).toBe(403);
      expect(errorOf(res)).toMatchObject({
        code: 'FORBIDDEN',
        message: "You don't have access to this.",
      });
    }
    const sameOrigin = await postLogin(body, {
      ...CLIENT_HEADERS,
      origin: 'http://localhost:5173',
    });
    expect(sameOrigin.statusCode).toBe(200);
  });

  it('allows 20 sign-in attempts per minute per IP, then answers 429 (04 §E.8)', async () => {
    for (let i = 0; i < 20; i += 1) {
      expect((await postLogin({ mobile: '6999999999', pin: '123456' })).statusCode).toBe(401);
    }
    const limited = await postLogin({ mobile: '6999999999', pin: '123456' });
    expect(limited.statusCode).toBe(429);
    expect(errorOf(limited).code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts sign-in attempts per IP even with a session cookie (review F-09)', async () => {
    const cookie = await loginCookie(app, (await createAdminUser(tdb.db)).mobile);
    for (let i = 0; i < 19; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: LOGIN_URL,
        headers: { ...CLIENT_HEADERS, cookie },
        payload: { mobile: '6999999999', pin: '123456' },
      });
      expect(res.statusCode).toBe(401);
    }
    // The 21st attempt from this IP, cookie or not.
    expect((await postLogin({ mobile: '6999999999', pin: '123456' })).statusCode).toBe(429);
  });

  it('trusts only the address nginx adds, not one the client sends (review F-08)', async () => {
    const from = (forwardedFor: string) =>
      app.inject({
        method: 'POST',
        url: LOGIN_URL,
        headers: { ...CLIENT_HEADERS, 'x-forwarded-for': forwardedFor },
        payload: { mobile: '6999999999', pin: '123456' },
      });
    // A client making up a new address each time still comes through the same nginx hop.
    for (let i = 0; i < 20; i += 1) {
      expect((await from(`10.0.0.${String(i)}, 203.0.113.7`)).statusCode).toBe(401);
    }
    expect((await from('10.0.0.99, 203.0.113.7')).statusCode).toBe(429);
    expect((await from('203.0.113.8')).statusCode).toBe(401); // another real client
  });

  it('never writes the PIN to the logs', async () => {
    const logs = await withLogCapture();
    const manager = await createAdminUser(tdb.db, { pin: '482913' });

    await postLogin({ mobile: manager.mobile, pin: '731946' });
    await postLogin({ mobile: manager.mobile, pin: '482913' });

    const log = logs.text();
    expect(log).not.toBe('');
    // A leaked PIN would appear as a JSON string value; bare digits can occur in timings.
    expect(log).not.toContain('"482913"');
    expect(log).not.toContain('"731946"');
    expect(log).not.toContain('"pin"');
  });
});

describe('GET /auth/me (04 §C.1 #3, §E.2)', () => {
  it('answers 401 without a session', async () => {
    const res = await getMe();
    expect(res.statusCode).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHENTICATED');
  });

  it('returns the signed-in user, permissions and session', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);

    const res = await getMe(cookie);

    expect(res.statusCode).toBe(200);
    expect(MeResponse.parse(res.json())).toMatchObject({
      user: { id: manager.id, role: 'manager', mobile: manager.mobile },
      session: { expiresAt: '2026-12-07T08:00:00.000Z' },
    });
  });

  it('logs the request with the signed-in user id and role (04 §F.6)', async () => {
    const logs = await withLogCapture();
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);

    await getMe(cookie);

    expect(logs.entries().filter((e) => e.msg === 'request' && e.route === ME_URL)).toMatchObject([
      { level: 30, method: 'GET', status: 200, actorId: manager.id, role: 'manager' },
    ]);
  });

  it('ends a session idle for more than 12 hours and clears the cookie (OD-04)', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);

    clock.advance(12 * HOUR + 1000);
    const res = await getMe(cookie);

    expect(res.statusCode).toBe(401);
    expect(sessionCookieOf(res)?.value).toBe('');
  });

  it('slides the idle timeout with activity, at most once a minute', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);
    const lastSeen = async () =>
      (
        await tdb.db
          .selectFrom('platform.admin_sessions')
          .select('last_seen_at')
          .where('user_id', '=', manager.id)
          .executeTakeFirstOrThrow()
      ).last_seen_at.toISOString();

    clock.advance(30 * 1000);
    expect((await getMe(cookie)).statusCode).toBe(200);
    expect(await lastSeen()).toBe('2026-11-30T08:00:00.000Z'); // < 60 s: not written

    clock.advance(11 * HOUR);
    expect((await getMe(cookie)).statusCode).toBe(200);
    expect(await lastSeen()).toBe('2026-11-30T19:00:30.000Z');

    clock.advance(11 * HOUR); // 22 h after sign-in, 11 h after the last request
    expect((await getMe(cookie)).statusCode).toBe(200);
  });

  it('ends every session 7 days after sign-in, even with activity', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);

    for (let i = 0; i < 15; i += 1) {
      clock.advance(11 * HOUR); // up to 165 h: still within 7 days (168 h)
      expect((await getMe(cookie)).statusCode).toBe(200);
    }
    clock.advance(11 * HOUR);
    expect((await getMe(cookie)).statusCode).toBe(401);
  });

  it('stops working when the user is deactivated', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ active: false })
      .where('id', '=', manager.id)
      .execute();

    expect((await getMe(cookie)).statusCode).toBe(401);
  });
});

describe('POST /auth/logout (04 §C.1 #2)', () => {
  it('revokes the session, clears the cookie and audits the sign-out', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);

    const res = await postLogout(cookie);

    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(sessionCookieOf(res)?.value).toBe('');
    expect((await getMe(cookie)).statusCode).toBe(401);
    expect(await auditActions(String(manager.id))).toEqual(['auth.login_succeeded', 'auth.logout']);
  });

  it('still answers 204 without a session or with an ended one', async () => {
    const manager = await createAdminUser(tdb.db);
    const cookie = await loginCookie(app, manager.mobile);
    await postLogout(cookie);

    expect((await postLogout()).statusCode).toBe(204);
    expect((await postLogout(cookie)).statusCode).toBe(204);
    expect(await auditActions(String(manager.id))).toEqual(['auth.login_succeeded', 'auth.logout']);
  });

  it('requires the admin-web client header', async () => {
    const res = await postLogout(undefined, {});
    expect(res.statusCode).toBe(403);
  });
});
