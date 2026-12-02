import { SettingsConflictDetails, SettingsResponse } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import argon2 from 'argon2';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { latestAuditId, latestEventSeq } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createCashier,
  setNumberSeries,
  setStoreSettings,
} from '../../../test/helpers/factories';
import { fixedClock, type TestClock } from '../../../test/helpers/fixed-clock';
import { captureLogs } from '../../../test/helpers/log-capture';
import { CLIENT_HEADERS, LOGIN_URL, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const SETTINGS_URL = '/api/admin/v1/settings';
const APPROVAL_PIN_URL = '/api/admin/v1/settings/owner-approval-pin';
const OWNER_PIN = '482913';

let tdb: TestDb;
let auditStart = 0;
let eventStart = 0;
let clock: TestClock;
let app: FastifyInstance;
let owner: { id: number; mobile: string };
let ownerCookie: string;
/** The settings row's version; the database clock stands still inside a test transaction. */
let version: number;

beforeEach(async () => {
  tdb = await openTestDb();
  auditStart = await latestAuditId(tdb.db);
  eventStart = await latestEventSeq(tdb.db);
  clock = fixedClock('2026-11-30T08:00:00.000Z');
  app = await buildTestApp({ db: tdb.db, clock });
  owner = await createAdminUser(tdb.db, { role: 'owner', pin: OWNER_PIN });
  ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
  version = await setStoreSettings(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const getSettings = (cookie?: string) =>
  app.inject({ method: 'GET', url: SETTINGS_URL, headers: cookie ? { cookie } : {} });
const patchSettings = (payload: object, ifMatch: number | null = version, cookie = ownerCookie) =>
  app.inject({
    method: 'PATCH',
    url: SETTINGS_URL,
    payload,
    headers: {
      ...CLIENT_HEADERS,
      cookie,
      ...(ifMatch === null ? {} : { 'if-match': `"${String(ifMatch)}"` }),
    },
  });
const putApprovalPin = (payload: object, cookie = ownerCookie) =>
  app.inject({
    method: 'PUT',
    url: APPROVAL_PIN_URL,
    payload,
    headers: { ...CLIENT_HEADERS, cookie },
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const managerCookie = async () => loginCookie(app, (await createAdminUser(tdb.db)).mobile);
const storedSettings = () =>
  tdb.db
    .selectFrom('platform.store_settings')
    .selectAll()
    .where('id', '=', 1)
    .executeTakeFirstOrThrow();
const settingsEvents = () =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['entity_type', 'entity_id', 'actor_type', 'actor_id', 'activity_type', 'payload'])
    .where('seq', '>', eventStart)
    .where('type', '=', 'settings.updated')
    .orderBy('seq')
    .execute();
const audits = (action: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['actor_type', 'actor_id', 'entity_type', 'entity_id', 'before', 'after'])
    .where('id', '>', auditStart)
    .where('action', '=', action)
    .orderBy('id')
    .execute();

describe('GET /settings (04 #87)', () => {
  it('answers 401 without a session', async () => {
    expect((await getSettings()).statusCode).toBe(401);
  });

  it('shows both roles the settings with an ETag, and never a PIN hash', async () => {
    const res = await getSettings(await managerCookie());

    expect(res.statusCode).toBe(200);
    expect(SettingsResponse.parse(res.json())).toMatchObject({
      shopName: 'Veggie Point',
      shopPhone: '+91 98200 12345',
      shopAddress: 'Shop 4, Green Market Road, Andheri West, Mumbai 400053',
      gstMode: 'none',
      gstin: null,
      upiId: 'veggiepoint@okaxis',
      editLimitPaise: 50_000,
      ownerApprovalPinSet: true,
      version,
    });
    expect(res.headers.etag).toBe(`"${String(version)}"`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain('argon2');
  });

  it('lists the next number of each series for the current financial year', async () => {
    clock.set('2031-06-01T06:00:00.000Z'); // FY 2031–32: no counter bills or credit notes yet
    ownerCookie = await loginCookie(app, owner.mobile, OWNER_PIN);
    await setNumberSeries(tdb.db, 'VP-P', '3132', 19);

    const body = SettingsResponse.parse((await getSettings(ownerCookie)).json());

    expect(body.numberSeries).toEqual([
      { key: 'VP-C', fyCode: '3132', nextCode: 'VP-C-3132-000001' },
      { key: 'VP-R', fyCode: '3132', nextCode: 'VP-R-3132-000001' },
      { key: 'VP-P', fyCode: '3132', nextCode: 'VP-P-3132-000019' },
    ]);
  });

  it('starts the new financial year at midnight in India on 1 April', async () => {
    const fyAt = async (instant: string) => {
      clock.set(instant);
      const cookie = await loginCookie(app, owner.mobile, OWNER_PIN);
      return SettingsResponse.parse((await getSettings(cookie)).json()).numberSeries[0]?.fyCode;
    };
    expect(await fyAt('2027-03-31T18:29:59.000Z')).toBe('2627');
    expect(await fyAt('2027-03-31T18:30:00.000Z')).toBe('2728');
  });
});

describe('PATCH /settings (04 #88)', () => {
  it('is for the owner only', async () => {
    const res = await patchSettings({ shopName: 'Green Basket' }, version, await managerCookie());
    expect(res.statusCode).toBe(403);
    expect(errorOf(res).code).toBe('FORBIDDEN');
  });

  it('needs If-Match', async () => {
    const res = await patchSettings({ shopName: 'Green Basket' }, null);
    expect(res.statusCode).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Refresh and try again.',
      details: { fieldErrors: { 'headers.if-match': 'Refresh and try again.' } },
    });
  });

  it('refuses a stale version and returns the settings as they are now', async () => {
    const res = await patchSettings({ shopName: 'Green Basket' }, version - 1);

    expect(res.statusCode).toBe(412);
    const error = errorOf(res);
    expect(error).toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: 'Updated elsewhere. Showing the latest.',
    });
    expect(SettingsConflictDetails.parse(error.details).current).toEqual(
      (await getSettings(ownerCookie)).json(),
    );
    expect((await storedSettings()).shop_name).toBe('Veggie Point');
    expect(await settingsEvents()).toEqual([]);
  });

  it('saves the changed fields, emits settings.updated and audits before and after', async () => {
    const res = await patchSettings({
      shopName: '  Green Basket  ',
      shopPhone: '+91 98200 12345', // unchanged
      upiId: 'greenbasket@okhdfcbank',
      editLimitPaise: 75_000,
    });

    expect(res.statusCode).toBe(200);
    const body = SettingsResponse.parse(res.json());
    expect(body).toMatchObject({
      shopName: 'Green Basket',
      upiId: 'greenbasket@okhdfcbank',
      editLimitPaise: 75_000,
    });
    expect(res.headers.etag).toBe(`"${String(body.version)}"`);
    expect(await storedSettings()).toMatchObject({
      shop_name: 'Green Basket',
      upi_id: 'greenbasket@okhdfcbank',
      edit_limit_paise: 75_000,
      updated_by_user_id: owner.id,
    });
    expect(await settingsEvents()).toEqual([
      {
        entity_type: 'settings',
        entity_id: '1',
        actor_type: 'admin_user',
        actor_id: owner.id,
        activity_type: null,
        payload: { fields: ['shopName', 'upiId', 'editLimit'] },
      },
    ]);
    expect(await audits('settings.update')).toEqual([
      {
        actor_type: 'admin_user',
        actor_id: owner.id,
        entity_type: 'settings',
        entity_id: '1',
        before: { shopName: 'Veggie Point', upiId: 'veggiepoint@okaxis', editLimitPaise: 50_000 },
        after: {
          shopName: 'Green Basket',
          upiId: 'greenbasket@okhdfcbank',
          editLimitPaise: 75_000,
        },
      },
    ]);
  });

  it('writes nothing when every sent value is already saved', async () => {
    const res = await patchSettings({ shopName: 'Veggie Point', gstMode: 'none' });

    expect(res.statusCode).toBe(200);
    expect(SettingsResponse.parse(res.json()).version).toBe(version);
    expect(await settingsEvents()).toEqual([]);
    expect(await audits('settings.update')).toEqual([]);
  });

  it('answers with the first failing field and every field error', async () => {
    const res = await patchSettings({ upiId: 'greenbasket', shopName: '' });

    expect(res.statusCode).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Enter the shop name.',
      details: {
        fieldErrors: {
          shopName: 'Enter the shop name.',
          upiId: 'Enter a valid UPI ID, e.g. veggiepoint@okaxis.',
        },
      },
    });
  });

  it('switches to Regular GST only with a GSTIN, stored or sent with it', async () => {
    const gstinRequired = {
      code: 'VALIDATION_FAILED',
      message: 'Enter the GSTIN.',
      details: { fieldErrors: { gstin: 'Enter the GSTIN.' } },
    };
    expect(errorOf(await patchSettings({ gstMode: 'regular' }))).toMatchObject(gstinRequired);

    const regular = await patchSettings({ gstMode: 'regular', gstin: '27ABCDE1234F1Z5' });
    expect(SettingsResponse.parse(regular.json())).toMatchObject({
      gstMode: 'regular',
      gstin: '27ABCDE1234F1Z5',
    });
    expect(errorOf(await patchSettings({ gstin: null }))).toMatchObject(gstinRequired);

    // Back to "Not registered": the GSTIN stays stored for the next switch.
    const none = await patchSettings({ gstMode: 'none' });
    expect(SettingsResponse.parse(none.json())).toMatchObject({
      gstMode: 'none',
      gstin: '27ABCDE1234F1Z5',
    });
    expect((await settingsEvents()).map((e) => e.payload)).toEqual([
      { fields: ['gstMode', 'gstin'] },
      { fields: ['gstMode'] },
    ]);
  });
});

describe('PUT /settings/owner-approval-pin (04 #89)', () => {
  const approvalHash = async () => (await storedSettings()).owner_approval_pin_hash;

  it('is for the owner only', async () => {
    const res = await putApprovalPin(
      { currentPin: '123456', newPin: '5678' },
      await managerCookie(),
    );
    expect(res.statusCode).toBe(403);
  });

  it('changes the approval PIN after the owner re-enters their back-office PIN', async () => {
    const res = await putApprovalPin({ currentPin: OWNER_PIN, newPin: '5678' });

    expect(res.statusCode).toBe(204);
    expect(await argon2.verify(await approvalHash(), '5678')).toBe(true);
    expect((await storedSettings()).updated_by_user_id).toBe(owner.id);
    expect((await settingsEvents()).map((e) => e.payload)).toEqual([
      { fields: ['ownerApprovalPin'] },
    ]);
    // The audit row records the change, never the PIN.
    expect(await audits('settings.owner_pin_change')).toEqual([
      {
        actor_type: 'admin_user',
        actor_id: owner.id,
        entity_type: 'settings',
        entity_id: '1',
        before: null,
        after: null,
      },
    ]);
  });

  it("refuses an active cashier's PIN; a disabled cashier's PIN is free", async () => {
    await createCashier(tdb.db, { pin: '5678' });
    await createCashier(tdb.db, { pin: '2468', active: false });

    const taken = await putApprovalPin({ currentPin: OWNER_PIN, newPin: '5678' });
    expect(taken.statusCode).toBe(409);
    expect(errorOf(taken)).toMatchObject({
      code: 'DUPLICATE_CASHIER_PIN',
      message: 'Pick a different PIN. Another cashier uses it.',
    });
    expect(await argon2.verify(await approvalHash(), '1234')).toBe(true);

    expect((await putApprovalPin({ currentPin: OWNER_PIN, newPin: '2468' })).statusCode).toBe(204);
  });

  it('answers WRONG_PIN and counts the try towards the sign-in lock', async () => {
    const res = await putApprovalPin({ currentPin: '000000', newPin: '5678' });

    expect(res.statusCode).toBe(422);
    expect(errorOf(res)).toMatchObject({ code: 'WRONG_PIN', message: 'Wrong PIN. Try again.' });
    const user = await tdb.db
      .selectFrom('platform.admin_users')
      .select('failed_attempts')
      .where('id', '=', owner.id)
      .executeTakeFirstOrThrow();
    expect(user.failed_attempts).toBe(1);
    expect(await audits('auth.login_failed')).toHaveLength(1);
    expect(await argon2.verify(await approvalHash(), '1234')).toBe(true);
  });

  it('locks like sign-in after 5 wrong PINs, refusing even the right one', async () => {
    for (let i = 0; i < 4; i += 1) {
      expect((await putApprovalPin({ currentPin: '000000', newPin: '5678' })).statusCode).toBe(422);
    }
    const fifth = await putApprovalPin({ currentPin: '000000', newPin: '5678' });
    expect(fifth.statusCode).toBe(423);
    expect(errorOf(fifth)).toMatchObject({
      code: 'LOCKED',
      details: { until: '2026-11-30T08:15:00.000Z' },
    });

    // A fresh app has an empty rate-limit store: the lock itself refuses the right PIN.
    await app.close();
    app = await buildTestApp({ db: tdb.db, clock });
    expect((await putApprovalPin({ currentPin: OWNER_PIN, newPin: '5678' })).statusCode).toBe(423);
    const signIn = await app.inject({
      method: 'POST',
      url: LOGIN_URL,
      headers: CLIENT_HEADERS,
      payload: { mobile: owner.mobile, pin: OWNER_PIN },
    });
    expect(signIn.statusCode).toBe(423);
  });

  it('allows 5 tries a minute per user (04 §E.8)', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await putApprovalPin({ currentPin: '1', newPin: '2' })).statusCode).toBe(400);
    }
    const limited = await putApprovalPin({ currentPin: OWNER_PIN, newPin: '5678' });
    expect(limited.statusCode).toBe(429);
    expect(errorOf(limited).code).toBe('RATE_LIMITED');
  });

  it('never writes the PINs to the logs', async () => {
    const logs = captureLogs();
    await app.close();
    app = await buildTestApp({ db: tdb.db, clock, logger: logs.logger });

    await putApprovalPin({ currentPin: '731946', newPin: '5678' });
    await putApprovalPin({ currentPin: OWNER_PIN, newPin: '5678' });

    const log = logs.text();
    expect(log).not.toBe('');
    for (const pin of [OWNER_PIN, '731946', '5678']) expect(log).not.toContain(`"${pin}"`);
  });
});
