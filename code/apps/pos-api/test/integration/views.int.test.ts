import { randomUUID } from 'node:crypto';

import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type Fixtures, type Harness, openHarness, saleBody } from '../helpers/harness';

/**
 * The read contracts the POS gives Admin (06 §E.3, review PR #2 F-04). Admin's Dashboard, Payments,
 * day close and Live terminals read these, so their numbers are pinned here.
 */
let h: Harness;
let fx: Fixtures;

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
});

const voidBill = (caller: { device: string; sid: string }, billNo: string) =>
  h.call('POST', `/bills/${billNo}/edits`, {
    ...caller,
    body: {
      expectRev: 1,
      reason: 'wrong_quantity',
      lines: [{ lineNo: 1, qtyMilli: 0 }],
      settlementMode: 'cash',
    },
    headers: { 'idempotency-key': randomUUID() },
  });

describe('sales.daily_mode_totals', () => {
  it('splits a split bill by mode; each mode counts the bill once (K7: never add counts across modes)', async () => {
    const ramesh = await h.counter();
    const sale = await h.call('POST', '/sales', {
      ...ramesh,
      body: saleBody(fx, { payment: { mode: 'split', cashPaise: 2000 } }),
    });
    expect(sale.statusCode).toBe(201);
    const rows = await h.admin
      .selectFrom('sales.daily_mode_totals')
      .select(['mode', 'sale_paise', 'refund_paise', 'net_paise', 'bill_count', 'void_count'])
      .orderBy('mode')
      .execute();
    expect(rows).toEqual([
      {
        mode: 'cash',
        sale_paise: 2000,
        refund_paise: 0,
        net_paise: 2000,
        bill_count: 1,
        void_count: 0,
      },
      {
        mode: 'upi',
        sale_paise: 3000,
        refund_paise: 0,
        net_paise: 3000,
        bill_count: 1,
        void_count: 0,
      },
    ]);
  });

  it('a voided bill counts as a void, not a bill, and its refund nets it to zero', async () => {
    const sunita = await h.counter('POS-01', 'sunita');
    await h.call('POST', '/sales', { ...sunita, body: saleBody(fx) });
    await h.call('POST', '/sales', { ...sunita, body: saleBody(fx) });
    expect((await voidBill(sunita, 'VP-C-2627-000001')).statusCode).toBe(201);

    const cash = await h.admin
      .selectFrom('sales.daily_mode_totals')
      .select(['sale_paise', 'refund_paise', 'net_paise', 'bill_count', 'void_count'])
      .where('mode', '=', 'cash')
      .executeTakeFirstOrThrow();
    expect(cash).toEqual({
      sale_paise: 10_000,
      refund_paise: 5000,
      net_paise: 5000,
      bill_count: 1,
      void_count: 1,
    });
  });
});

describe('sales.terminal_live_status', () => {
  /** The view compares with the database's own clock: move the test's rows to "now". */
  const toNow = async () => {
    await sql`update sales.bills set business_date = (now() at time zone 'Asia/Kolkata')::date`.execute(
      h.admin,
    );
    await sql`update sales.terminal_devices set last_seen_at = now()`.execute(h.admin);
  };
  const live = (terminal: 'POS-01' | 'POS-02') =>
    h.admin
      .selectFrom('sales.terminal_live_status')
      .select(['cashier_id', 'is_online', 'bills_today', 'sales_today_paise', 'last_bill_at'])
      .where('terminal_id', '=', fx.terminals[terminal])
      .executeTakeFirstOrThrow();

  it("shows who is signed in, whether the counter is online, and today's bills without voids", async () => {
    const sunita = await h.counter('POS-01', 'sunita');
    await h.call('POST', '/sales', { ...sunita, body: saleBody(fx) });
    await h.call('POST', '/sales', { ...sunita, body: saleBody(fx) });
    await voidBill(sunita, 'VP-C-2627-000002');
    await toNow();

    expect(await live('POS-01')).toMatchObject({
      cashier_id: fx.cashiers.sunita,
      is_online: true,
      bills_today: 1,
      sales_today_paise: 5000,
    });
    expect((await live('POS-01')).last_bill_at).toBeInstanceOf(Date);
    expect(await live('POS-02')).toEqual({
      cashier_id: null,
      is_online: false,
      bills_today: 0,
      sales_today_paise: 0,
      last_bill_at: null,
    });
  });

  it("does not count yesterday's bills as today's", async () => {
    const ramesh = await h.counter();
    await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });
    await toNow();
    await sql`update sales.bills set business_date = business_date - 1`.execute(h.admin);
    expect(await live('POS-01')).toMatchObject({ bills_today: 0, sales_today_paise: 0 });
  });

  it('a device that is unpaired, silent for 60 s, or from an old pairing is not online', async () => {
    await h.counter();
    await toNow();
    expect(await live('POS-01')).toMatchObject({ is_online: true });

    await sql`update sales.terminal_devices set last_seen_at = now() - interval '61 seconds'`.execute(
      h.admin,
    );
    expect(await live('POS-01')).toMatchObject({ is_online: false });

    await toNow();
    await h.admin
      .updateTable('staff.terminals')
      .set({ device_epoch: sql`device_epoch + 1` })
      .execute();
    expect(await live('POS-01')).toMatchObject({ is_online: false });
  });
});
