import { ReopenDayCloseResponse } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createDayClose } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

const DATE = '2026-12-01';

let tdb: TestDb;
let app: FastifyInstance;
let owner: { id: number; mobile: string; name: string };
let ownerCookie: string;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const reopen = (date: string, payload: object = {}, cookie = ownerCookie) =>
  app.inject({
    method: 'POST',
    url: `/api/admin/v1/day-closes/${date}/reopen`,
    headers: { ...CLIENT_HEADERS, cookie },
    payload,
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;

describe('POST /day-closes/{date}/reopen (04 #38)', () => {
  it('reopens a closed day for the owner, saying who did it and why', async () => {
    const day = await createDayClose(tdb.db, { businessDate: DATE, approvedByUserId: owner.id });

    const res = await reopen(DATE, { reason: 'Recount the notes' });

    expect(res.statusCode).toBe(200);
    expect(ReopenDayCloseResponse.parse(res.json())).toEqual({
      businessDate: DATE,
      status: 'reopened',
      reopenedBy: { id: owner.id, name: owner.name },
      reopenedAt: '2026-12-02T06:00:00.000Z',
    });
    const row = await tdb.db
      .selectFrom('finance.day_closes')
      .select(['status', 'reopened_by_user_id', 'reopen_reason', 'opening_float_paise'])
      .where('id', '=', day.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({
      status: 'reopened',
      reopened_by_user_id: owner.id,
      reopen_reason: 'Recount the notes',
      opening_float_paise: 200_000,
    });
    const event = await tdb.db
      .selectFrom('platform.app_events')
      .select(['text', 'payload'])
      .where('type', '=', 'day_close.changed')
      .where('entity_id', '=', DATE)
      .orderBy('seq', 'desc')
      .executeTakeFirstOrThrow();
    expect(event).toEqual({ text: null, payload: { businessDate: DATE, status: 'reopened' } });
  });

  it('refuses a day that is not closed, and one that does not exist', async () => {
    await createDayClose(tdb.db, {
      businessDate: DATE,
      approvedByUserId: owner.id,
      status: 'reopened',
    });

    const twice = await reopen(DATE);
    expect(twice.statusCode).toBe(409);
    expect(errorOf(twice)).toMatchObject({
      code: 'DAY_NOT_CLOSED',
      message: 'This day is not closed.',
    });
    expect((await reopen('2020-01-01')).statusCode).toBe(404);
    expect((await reopen('2026-13-01')).statusCode).toBe(400);
    expect((await reopen(DATE, { reason: 'x'.repeat(121) })).statusCode).toBe(400);
  });

  it('is for the owner only', async () => {
    await createDayClose(tdb.db, { businessDate: DATE, approvedByUserId: owner.id });
    const manager = await createAdminUser(tdb.db);

    const res = await reopen(DATE, {}, await loginCookie(app, manager.mobile));

    expect(res.statusCode).toBe(403);
  });
});
