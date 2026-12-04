import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type Fixtures, type Harness, openHarness, saleBody } from '../helpers/harness';

/** The 06 §F.8 boundary cases, through the API (review PR #2, F-04). */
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

const DAY = 24 * 3_600_000;
const tomato = (qtyMilli: number, entryMode = 'scale') => ({
  productId: fx.products.tomato,
  qtyMilli,
  unitPricePaise: 4000,
  entryMode,
});
const edit = (caller: { device: string; sid: string }, body: Record<string, unknown>) =>
  h.call('POST', '/bills/VP-C-2627-000001/edits', {
    ...caller,
    body: { expectRev: 1, reason: 'wrong_quantity', ...body },
    headers: { 'idempotency-key': randomUUID() },
  });
const bill = () => h.admin.selectFrom('sales.bills').selectAll().executeTakeFirstOrThrow();

describe('business date at IST midnight (A16)', () => {
  it('23:59:59 IST is still today; 00:00:00 IST is tomorrow', async () => {
    const ramesh = await h.counter();
    h.clock.set(new Date('2026-12-04T18:29:59.000Z'));
    await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });
    h.clock.set(new Date('2026-12-04T18:30:00.000Z'));
    await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });

    const dates = await h.admin
      .selectFrom('sales.bills')
      .select(['bill_no', 'business_date'])
      .orderBy('bill_no')
      .execute();
    expect(dates.map((b) => [b.bill_no, b.business_date])).toEqual([
      ['VP-C-2627-000001', '2026-12-04'],
      ['VP-C-2627-000002', '2026-12-05'],
    ]);
  });
});

describe('edits', () => {
  it('a 40-day-old bill can still be edited; the refund lands on the edit day (A8, OD-40)', async () => {
    const device = await h.pair('POS-01');
    const sid = await h.signIn(device, 'POS-01', 'ramesh');
    await h.call('POST', '/sales', { device, sid, body: saleBody(fx) });

    h.clock.advance(40 * DAY);
    const later = { device, sid: await h.signIn(device, 'POS-01', 'ramesh') };
    const res = await edit(later, {
      lines: [{ lineNo: 1, qtyMilli: 1000 }],
      settlementMode: 'cash',
    });
    expect(res.statusCode).toBe(201);

    const refund = await h.admin
      .selectFrom('sales.bill_payments')
      .select(['amount_paise', 'business_date'])
      .where('direction', '=', 'refund')
      .executeTakeFirstOrThrow();
    expect(refund).toEqual({
      amount_paise: 1000,
      business_date: '2027-01-13',
    });
    expect((await bill()).business_date).toBe('2026-12-04');
  });

  it('a quantity change that keeps the total needs no settlement, moves no money and no stock', async () => {
    const ramesh = await h.counter();
    await h.call('POST', '/sales', {
      ...ramesh,
      body: saleBody(fx, { lines: [tomato(1250), tomato(500)], expectedTotalPaise: 7000 }),
    });
    const res = await edit(ramesh, {
      lines: [
        { lineNo: 1, qtyMilli: 1500 },
        { lineNo: 2, qtyMilli: 250 },
      ],
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      edit: { deltaPaise: 0, settlementMode: null, creditNoteNo: null },
    });
    expect(await bill()).toMatchObject({ rev: 2, total_paise: 7000 });
    const directions = await h.admin
      .selectFrom('sales.bill_payments')
      .select('direction')
      .execute();
    expect(directions.map((p) => p.direction)).toEqual(['sale']);
    const moves = await h.admin
      .selectFrom('inventory.stock_movements')
      .select('delta_milli')
      .execute();
    expect(moves.map((m) => m.delta_milli)).toEqual([-1750]);
  });
});

describe('sales', () => {
  it('split with 0 cash stores one UPI payment', async () => {
    const ramesh = await h.counter();
    const res = await h.call('POST', '/sales', {
      ...ramesh,
      body: saleBody(fx, { payment: { mode: 'split', cashPaise: 0 } }),
    });
    expect(res.statusCode).toBe(201);
    const payments = await h.admin
      .selectFrom('sales.bill_payments')
      .select(['mode', 'amount_paise'])
      .execute();
    expect(payments).toEqual([{ mode: 'upi', amount_paise: 5000 }]);
  });

  it('split with all cash stores one cash payment', async () => {
    const ramesh = await h.counter();
    await h.call('POST', '/sales', {
      ...ramesh,
      body: saleBody(fx, { payment: { mode: 'split', cashPaise: 5000 } }),
    });
    const payments = await h.admin
      .selectFrom('sales.bill_payments')
      .select(['mode', 'amount_paise'])
      .execute();
    expect(payments).toEqual([{ mode: 'cash', amount_paise: 5000 }]);
  });

  it('a typed_amount line keeps its entry mode and is priced from its quantity', async () => {
    const ramesh = await h.counter();
    const res = await h.call('POST', '/sales', {
      ...ramesh,
      body: saleBody(fx, { lines: [tomato(500, 'typed_amount')], expectedTotalPaise: 2000 }),
    });
    expect(res.statusCode).toBe(201);
    const line = await h.admin
      .selectFrom('sales.bill_lines')
      .select(['entry_mode', 'qty_milli', 'amount_paise'])
      .executeTakeFirstOrThrow();
    expect(line).toEqual({ entry_mode: 'typed_amount', qty_milli: 500, amount_paise: 2000 });
  });
});
