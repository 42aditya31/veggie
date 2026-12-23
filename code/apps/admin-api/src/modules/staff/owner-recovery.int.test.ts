import { randomUUID } from 'node:crypto';

import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '@/app';
import { generateSetupKey, setupKeyId } from '@/shared/setup-key';

import { latestAuditId } from '../../../test/helpers/audit';
import { createTestContainer } from '../../../test/helpers/build-test-app';
import { createAdminUser } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, LOGIN_URL, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';
import { SETUP_KEY_ENTITY, SETUP_KEY_FAILED } from './owner-recovery.repository';

/** Owner PIN reset with the setup key, #100 (spec 17 §2). */

const RESET_URL = '/api/admin/v1/auth/owner-recovery';
const OLD_PIN = '123456';
const NEW_PIN = '482913';

let tdb: TestDb;
let app: FastifyInstance;
let container: ReturnType<typeof createTestContainer>;
let owner: Awaited<ReturnType<typeof createAdminUser>>;
let setup: { key: string; hash: string };
let auditStart: number;

/** A fresh app per test: the 3-an-hour limit is kept in the app's memory. */
async function start(env: Record<string, string> = { OWNER_RECOVERY_KEY_HASH: setup.hash }) {
  container = createTestContainer({
    db: tdb.db,
    clock: fixedClock('2026-12-13T06:00:00.000Z'),
    env,
  });
  app = await buildApp(container);
}

beforeEach(async () => {
  tdb = await openTestDb();
  setup = generateSetupKey();
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OLD_PIN });
  auditStart = await latestAuditId(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const reset = (
  body: Record<string, string> = { newPin: NEW_PIN, confirmPin: NEW_PIN, setupKey: setup.key },
  headers: Record<string, string> = CLIENT_HEADERS,
) => app.inject({ method: 'POST', url: RESET_URL, headers, payload: body });

const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;

const signIn = (pin: string) =>
  app.inject({
    method: 'POST',
    url: LOGIN_URL,
    headers: CLIENT_HEADERS,
    payload: { mobile: owner.mobile, pin },
  });

const audits = (action: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['actor_type', 'entity_type', 'entity_id', 'after'])
    .where('id', '>', auditStart)
    .where('action', '=', action)
    .execute();

describe('POST /auth/owner-recovery (#100)', () => {
  it('sets the new PIN, clears the lock and ends every owner session', async () => {
    await start();
    const cookie = await loginCookie(app, owner.mobile, OLD_PIN);
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ failed_attempts: 5, locked_until: new Date('2026-12-13T06:10:00.000Z') })
      .where('id', '=', owner.id)
      .execute();

    const res = await reset();

    expect(res.statusCode).toBe(204);
    const user = await tdb.db
      .selectFrom('platform.admin_users')
      .select(['failed_attempts', 'locked_until'])
      .where('id', '=', owner.id)
      .executeTakeFirstOrThrow();
    expect(user).toEqual({ failed_attempts: 0, locked_until: null });
    const me = await app.inject({ url: '/api/admin/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
    expect((await signIn(NEW_PIN)).statusCode).toBe(200);
    expect((await signIn(OLD_PIN)).statusCode).toBe(401);
  });

  it('writes who, how and from where in the audit log, never the key or the PIN', async () => {
    await start();
    await reset();

    const [pinRow] = await audits('admin_user.reset_pin');
    expect(pinRow).toMatchObject({
      actor_type: 'system',
      entity_type: 'admin_user',
      entity_id: String(owner.id),
      after: { via: 'setup_key', ip: '127.0.0.1' },
    });
    const [keyRow] = await audits('owner_recovery.used');
    expect(keyRow).toMatchObject({
      entity_type: SETUP_KEY_ENTITY,
      entity_id: setupKeyId(setup.hash),
    });
    const text = JSON.stringify([pinRow, keyRow]);
    expect(text).not.toContain(setup.key);
    expect(text).not.toContain(setup.hash);
    expect(text).not.toContain(NEW_PIN);
  });

  it('uses the key up: a second reset with it is refused', async () => {
    await start();
    expect((await reset()).statusCode).toBe(204);

    const again = await reset({ newPin: '777777', confirmPin: '777777', setupKey: setup.key });

    expect(again.statusCode).toBe(403);
    expect(errorOf(again)).toMatchObject({
      message: 'This setup key was already used. Make a new one on the server.',
      details: { reason: 'key_used' },
    });
    expect((await signIn(NEW_PIN)).statusCode).toBe(200);
  });

  it('a wrong key is a field error, is counted, and changes nothing', async () => {
    await start();

    const res = await reset({
      newPin: NEW_PIN,
      confirmPin: NEW_PIN,
      setupKey: generateSetupKey().key,
    });

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).details).toEqual({
      fieldErrors: { setupKey: 'Wrong setup key. Check it and try again.' },
    });
    expect(await audits(SETUP_KEY_FAILED)).toHaveLength(1);
    expect((await signIn(OLD_PIN)).statusCode).toBe(200);
  });

  it('switches the key off after 10 wrong tries, even for the right key', async () => {
    await start();
    const service = container.ownerRecovery;
    for (let i = 0; i < 10; i += 1) {
      await expect(
        service.recover(
          { newPin: NEW_PIN, confirmPin: NEW_PIN, setupKey: `wrong-${String(i)}` },
          { requestId: randomUUID(), ip: '10.0.0.9' },
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }

    const res = await reset();

    expect(res.statusCode).toBe(403);
    expect(errorOf(res).details).toEqual({ reason: 'key_switched_off' });
    expect((await signIn(OLD_PIN)).statusCode).toBe(200);
  });

  it('a new key starts with no wrong tries', async () => {
    await start();
    for (let i = 0; i < 10; i += 1) {
      await container.ownerRecovery
        .recover(
          { newPin: NEW_PIN, confirmPin: NEW_PIN, setupKey: 'wrong' },
          { requestId: randomUUID(), ip: '10.0.0.9' },
        )
        .catch(() => undefined);
    }
    await app.close();
    setup = generateSetupKey();
    await start();

    expect((await reset()).statusCode).toBe(204);
  });

  it('is off when the server has no key hash', async () => {
    await start({});

    const res = await reset();

    expect(res.statusCode).toBe(403);
    expect(errorOf(res).details).toEqual({ reason: 'recovery_off' });
  });

  it('checks the form: matching 6-digit PINs and a key', async () => {
    await start();

    const res = await reset({ newPin: NEW_PIN, confirmPin: '000000', setupKey: '' });

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).details).toMatchObject({
      fieldErrors: { setupKey: 'Enter the setup key.' },
    });
    const mismatch = await reset({ newPin: NEW_PIN, confirmPin: '000000', setupKey: setup.key });
    expect(errorOf(mismatch).details).toEqual({
      fieldErrors: { confirmPin: "The PINs don't match." },
    });
  });

  it('refuses a request without the website header (CSRF, 04 §E.4)', async () => {
    await start();

    const res = await reset(undefined, {});

    expect(res.statusCode).toBe(403);
    expect((await signIn(OLD_PIN)).statusCode).toBe(200);
  });

  it('allows 3 tries an hour from one address', async () => {
    await start();
    const wrong = { newPin: NEW_PIN, confirmPin: NEW_PIN, setupKey: 'wrong' };
    for (let i = 0; i < 3; i += 1) expect((await reset(wrong)).statusCode).toBe(400);

    const fourth = await reset();

    expect(fourth.statusCode).toBe(429);
    expect(errorOf(fourth).message).toBe('Too many tries. Wait an hour and try again.');
    expect(await audits(SETUP_KEY_FAILED)).toHaveLength(3);
  });
});
