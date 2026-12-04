import { randomUUID } from 'node:crypto';

import { ReceiveUdhaarResponse } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createCustomer } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

let tdb: TestDb;
let app: FastifyInstance;
let managerCookie: string;

async function start(now = '2026-12-02T06:00:00.000Z') {
  app = await buildTestApp({ db: tdb.db, clock: fixedClock(now) });
  managerCookie = await loginCookie(app, (await createAdminUser(tdb.db)).mobile);
}

beforeEach(async () => {
  tdb = await openTestDb();
  await start();
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const pay = (
  customerId: number,
  amountPaise: unknown,
  options: { key?: string | null; cookie?: string } = {},
) =>
  app.inject({
    method: 'POST',
    url: `/api/admin/v1/customers/${String(customerId)}/udhaar-receipts`,
    headers: {
      ...CLIENT_HEADERS,
      cookie: options.cookie ?? managerCookie,
      ...(options.key === null ? {} : { 'idempotency-key': options.key ?? randomUUID() }),
    },
    payload: { amountPaise },
  });
const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;

describe('POST /customers/{id}/udhaar-receipts (04 #30)', () => {
  it.each([
    ['2026-12-02T18:29:59.000Z', '2026-12-02'],
    ['2026-12-02T18:30:00.000Z', '2026-12-03'],
  ])('a receipt made at %s belongs to %s: the day ends at midnight in India', async (now, day) => {
    await app.close();
    await start(now);
    const khan = await createCustomer(tdb.db, { udhaarDuePaise: 10_000 });

    const { receipt } = ReceiveUdhaarResponse.parse((await pay(khan.id, 10_000)).json());

    expect(receipt.businessDate).toBe(day);
    const rows = await tdb.db
      .selectFrom('finance.udhaar_receipts as r')
      .innerJoin('customers.udhaar_ledger as l', 'l.id', 'r.ledger_entry_id')
      .select(['r.business_date as receipt', 'l.business_date as ledger'])
      .where('r.code', '=', receipt.code)
      .execute();
    expect(rows).toEqual([{ receipt: day, ledger: day }]);
  });

  it('takes a payment, gives a receipt number and leaves the rest of the debt', async () => {
    const khan = await createCustomer(tdb.db, { udhaarDuePaise: 120_000 });

    const res = await pay(khan.id, 50_000);

    expect(res.statusCode).toBe(201);
    expect(res.headers.location).toBe(`/api/admin/v1/customers/${String(khan.id)}/ledger`);
    const body = ReceiveUdhaarResponse.parse(res.json());
    expect(body.receipt.code).toMatch(/^VP-P-2627-\d{6}$/);
    expect(body).toMatchObject({
      receipt: { amountPaise: 50_000, businessDate: '2026-12-02', mode: 'cash' },
      customer: { id: khan.id, udhaarDuePaise: 70_000 },
    });
    const ledger = await tdb.db
      .selectFrom('customers.udhaar_ledger')
      .select(['entry_type', 'amount_paise', 'description'])
      .where('customer_id', '=', khan.id)
      .executeTakeFirstOrThrow();
    expect(ledger).toEqual({
      entry_type: 'payment',
      amount_paise: -50_000,
      description: `Payment received ${body.receipt.code}`,
    });
    const event = await tdb.db
      .selectFrom('platform.app_events')
      .select(['text', 'payload'])
      .where('type', '=', 'customer.updated')
      .where('entity_id', '=', String(khan.id))
      .executeTakeFirstOrThrow();
    expect(event).toEqual({
      text: 'Udhaar payment ₹500 received',
      payload: { customerId: khan.id, change: 'udhaar_payment', receiptCode: body.receipt.code },
    });
  });

  it('takes only what is owed, and nothing when nothing is owed', async () => {
    const khan = await createCustomer(tdb.db, { udhaarDuePaise: 120_000 });

    const capped = ReceiveUdhaarResponse.parse((await pay(khan.id, 500_000)).json());
    expect(capped).toMatchObject({
      receipt: { amountPaise: 120_000 },
      customer: { udhaarDuePaise: 0 },
    });
    const paidUp = await pay(khan.id, 100);
    expect(paidUp.statusCode).toBe(422);
    expect(errorOf(paidUp)).toMatchObject({
      code: 'UDHAAR_AMOUNT_INVALID',
      message: 'Enter an amount',
    });
  });

  it('starts a new number series each financial year', async () => {
    await app.close();
    await start('2027-04-01T06:00:00.000Z');
    const khan = await createCustomer(tdb.db, { udhaarDuePaise: 10_000 });

    const body = ReceiveUdhaarResponse.parse((await pay(khan.id, 10_000)).json());

    expect(body.receipt.code).toMatch(/^VP-P-2728-\d{6}$/);
  });

  it('books a payment once per Idempotency-Key, and asks for a key and a real amount', async () => {
    const khan = await createCustomer(tdb.db, { udhaarDuePaise: 120_000 });
    const key = randomUUID();

    const first = await pay(khan.id, 30_000, { key });
    const replay = await pay(khan.id, 30_000, { key });

    expect(replay.json()).toEqual(first.json());
    const receipts = await tdb.db
      .selectFrom('finance.udhaar_receipts')
      .select('id')
      .where('customer_id', '=', khan.id)
      .execute();
    expect(receipts).toHaveLength(1);
    expect((await pay(khan.id, 30_000, { key: null })).statusCode).toBe(400);
    expect(errorOf(await pay(khan.id, -5)).message).toBe('Enter an amount');
    expect((await pay(2_147_000_000, 100)).statusCode).toBe(404);
  });
});
