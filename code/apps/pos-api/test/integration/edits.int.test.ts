import { randomUUID } from 'node:crypto';

import { BillEditResponse } from '@vp/pos-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { type Fixtures, type Harness, openHarness, OWNER_PIN, saleBody } from '../helpers/harness';

let h: Harness;
let fx: Fixtures;
let device: string;
let sid: string;

interface ErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
  ({ device, sid } = await h.counter());
  // VP-C-2627-000001: tomato 1.5 kg (₹60) + banana 2 dozen (₹120) = ₹180, UPI.
  const res = await h.call('POST', '/sales', {
    device,
    sid,
    body: saleBody(fx, {
      lines: [
        { productId: fx.products.tomato, qtyMilli: 1500, unitPricePaise: 4000, entryMode: 'scale' },
        { productId: fx.products.banana, qtyMilli: 2000, unitPricePaise: 6000, entryMode: 'count' },
      ],
      payment: { mode: 'upi' },
      expectedTotalPaise: 18_000,
    }),
  });
  expect(res.statusCode).toBe(201);
});

const BILL = 'VP-C-2627-000001';
const edit = (body: Record<string, unknown>, who = { device, sid }, key = randomUUID()) =>
  h.call('POST', `/bills/${BILL}/edits`, {
    ...who,
    body: { expectRev: 1, reason: 'wrong_quantity', ...body },
    headers: { 'idempotency-key': key },
  });

describe('POST /bills/{billNo}/edits (C.11)', () => {
  it('reduces a line: refund, credit note, stock back, new revision and events', async () => {
    const res = await edit({ lines: [{ lineNo: 1, qtyMilli: 0 }], settlementMode: 'upi' });
    expect(res.statusCode).toBe(201);
    const body = BillEditResponse.parse(res.json());
    expect(body.edit).toEqual({
      toRev: 2,
      deltaPaise: -6000,
      settlementMode: 'upi',
      creditNoteNo: 'VP-R-2627-000001',
      status: 'edited',
      approvedByName: null,
      approvalReason: null,
    });
    expect(body.receiptMark).toBe('REVISED');
    expect(body.bill).toMatchObject({
      rev: 2,
      status: 'edited',
      totalPaise: 12_000,
      originalTotalPaise: 18_000,
      itemCount: 1,
      payments: { net: [{ mode: 'upi', amountPaise: 12_000 }] },
    });
    expect(body.bill.edits[0]).toMatchObject({
      reason: 'Wrong quantity',
      changes: [{ productId: fx.products.tomato, name: 'Tomato', unit: 'kg', changeMilli: -1500 }],
      editedBy: { shortName: 'Ramesh' },
    });
    const stock = await h.admin
      .selectFrom('inventory.stock_levels')
      .select('on_hand_milli')
      .where('product_id', '=', fx.products.tomato)
      .executeTakeFirstOrThrow();
    expect(stock.on_hand_milli).toBe(18_500);
    const [edited] = await h.events('bill.edited');
    expect(edited?.text).toBe(`Bill ${BILL} edited · refund ₹60`);
  });

  it('an increase collects money and never needs a PIN on an own bill', async () => {
    const res = await edit({ lines: [{ lineNo: 1, qtyMilli: 2000 }], settlementMode: 'cash' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ edit: { deltaPaise: 2000, creditNoteNo: null } });
    expect((await h.events('bill.edited'))[0]?.text).toBe(`Bill ${BILL} edited · collected ₹20`);
  });

  it('a void needs approval; a Manager PIN approves it', async () => {
    const lines = [
      { lineNo: 1, qtyMilli: 0 },
      { lineNo: 2, qtyMilli: 0 },
    ];
    const needs = await edit({ lines, settlementMode: 'cash' });
    expect(needs.statusCode).toBe(422);
    expect(needs.json<ErrorBody>().error).toEqual(
      expect.objectContaining({
        code: 'APPROVAL_REQUIRED',
        message: 'Removing every item voids the bill. Ask a manager.',
        details: {
          reason: 'void',
          reasonText: 'Removing every item voids the bill',
          approverNames: ['Sunita', 'Anil Shah'],
        },
      }),
    );
    const res = await edit({ lines, settlementMode: 'cash', approvalPin: '3333' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      edit: {
        status: 'voided',
        approvedByName: 'Sunita Rao',
        approvalReason: 'void',
        creditNoteNo: 'VP-R-2627-000001',
      },
      receiptMark: 'VOIDED',
      bill: { status: 'voided', totalPaise: 0, lines: [] },
    });
    expect((await h.events('bill.edited'))[0]?.text).toBe(`Bill ${BILL} voided · refund ₹180`);
    const again = await edit({ expectRev: 2, lines: [{ lineNo: 1, qtyMilli: 1000 }] });
    expect(again.json<ErrorBody>().error).toMatchObject({
      code: 'BILL_ALREADY_VOIDED',
      message: 'Voided · cannot edit',
    });
  });

  it('the owner PIN approves as "Anil Shah (owner)"; an own PIN never does', async () => {
    const lines = [
      { lineNo: 1, qtyMilli: 0 },
      { lineNo: 2, qtyMilli: 0 },
    ];
    const own = await edit({ lines, settlementMode: 'cash', approvalPin: '1111' });
    expect(own.json<ErrorBody>().error).toMatchObject({
      code: 'APPROVAL_PIN_INVALID',
      message: 'Wrong PIN',
    });
    const owner = await edit({ lines, settlementMode: 'cash', approvalPin: OWNER_PIN });
    expect(owner.json()).toMatchObject({ edit: { approvedByName: 'Anil Shah (owner)' } });
    const row = await h.admin.selectFrom('sales.bill_edits').selectAll().executeTakeFirstOrThrow();
    expect(row).toMatchObject({
      approved_by_owner: true,
      approved_by_cashier_id: null,
      approval_reason: 'void',
    });
  });

  it('another cashier\'s bill needs approval: "Billed by Ramesh"', async () => {
    const two = await h.pair('POS-02');
    const pooja = { device: two, sid: await h.signIn(two, 'POS-02', 'pooja') };
    const res = await edit(
      { lines: [{ lineNo: 1, qtyMilli: 1000 }], settlementMode: 'cash' },
      pooja,
    );
    expect(res.json<ErrorBody>().error).toMatchObject({
      code: 'APPROVAL_REQUIRED',
      message: 'Billed by Ramesh. Ask a manager.',
    });
  });

  it('a Manager never needs a PIN', async () => {
    await h.call('DELETE', '/session', { device, sid });
    const sunita = { device, sid: await h.signIn(device, 'POS-01', 'sunita') };
    const res = await edit(
      {
        lines: [
          { lineNo: 1, qtyMilli: 0 },
          { lineNo: 2, qtyMilli: 0 },
        ],
        settlementMode: 'cash',
      },
      sunita,
    );
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ edit: { approvedByName: null, approvalReason: null } });
  });

  it('refund exactly at the limit needs no PIN, one paisa more does', async () => {
    await h.admin.updateTable('platform.store_settings').set({ edit_limit_paise: 6000 }).execute();
    expect(
      (await edit({ lines: [{ lineNo: 1, qtyMilli: 0 }], settlementMode: 'cash' })).statusCode,
    ).toBe(201);
    await h.admin.updateTable('platform.store_settings').set({ edit_limit_paise: 5999 }).execute();
    const res = await edit({
      expectRev: 2,
      lines: [{ lineNo: 2, qtyMilli: 1000 }],
      settlementMode: 'cash',
    });
    expect(res.json<ErrorBody>().error).toMatchObject({
      code: 'APPROVAL_REQUIRED',
      message: 'Refund above ₹59.99. Ask a manager.',
    });
  });

  it.each([
    [
      'no change',
      { lines: [{ lineNo: 1, qtyMilli: 1500 }] },
      422,
      'EDIT_NO_CHANGE',
      'No changes yet',
    ],
    [
      'a new line',
      { lines: [{ lineNo: 9, qtyMilli: 1000 }] },
      422,
      'EDIT_ADDS_ITEM',
      "New items can't be added to a saved bill.",
    ],
    [
      'no settlement mode',
      { lines: [{ lineNo: 1, qtyMilli: 1000 }] },
      422,
      'SETTLEMENT_MODE_REQUIRED',
      'Pick Refund by or Collect by.',
    ],
    [
      'udhaar',
      { lines: [{ lineNo: 1, qtyMilli: 1000 }], settlementMode: 'credit' },
      422,
      'SETTLEMENT_MODE_NOT_ALLOWED',
      'Udhaar is only for bills that used udhaar.',
    ],
    [
      'an old revision',
      { expectRev: 7, lines: [{ lineNo: 1, qtyMilli: 1000 }] },
      409,
      'BILL_REVISION_CONFLICT',
      'This bill changed on another counter. Showing the latest.',
    ],
    [
      'half a dozen',
      { lines: [{ lineNo: 2, qtyMilli: 1500 }] },
      400,
      'VALIDATION_FAILED',
      'Something is wrong with this edit. Check the quantities.',
    ],
  ] as const)('refuses %s', async (_name, body, status, code, message) => {
    const res = await edit(body);
    expect(res.statusCode).toBe(status);
    expect(res.json<ErrorBody>().error).toMatchObject({ code, message });
  });

  it('a revision conflict carries the latest bill', async () => {
    await edit({ lines: [{ lineNo: 1, qtyMilli: 1000 }], settlementMode: 'cash' });
    const res = await edit({ lines: [{ lineNo: 1, qtyMilli: 500 }], settlementMode: 'cash' });
    expect(res.json<ErrorBody>().error.details).toMatchObject({ bill: { rev: 2 } });
  });

  it('the same Idempotency-Key replays the saved edit (200)', async () => {
    const key = randomUUID();
    const body = { lines: [{ lineNo: 1, qtyMilli: 1000 }], settlementMode: 'cash' };
    expect((await edit(body, { device, sid }, key)).statusCode).toBe(201);
    // The plugin's stored answer is gone (e.g. lost): the bill_edits key still replays.
    await h.admin.deleteFrom('sales.idempotency_keys').execute();
    const again = await edit(body, { device, sid }, key);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ edit: { toRev: 2 } });
    expect(await h.admin.selectFrom('sales.bill_edits').selectAll().execute()).toHaveLength(1);
  });

  it('5 wrong approval PINs lock approvals on the counter', async () => {
    const lines = [
      { lineNo: 1, qtyMilli: 0 },
      { lineNo: 2, qtyMilli: 0 },
    ];
    for (let i = 0; i < 5; i += 1) {
      expect((await edit({ lines, settlementMode: 'cash', approvalPin: '0000' })).statusCode).toBe(
        422,
      );
    }
    const locked = await edit({ lines, settlementMode: 'cash', approvalPin: '3333' });
    expect(locked.statusCode).toBe(423);
    expect(locked.json<ErrorBody>().error.code).toBe('LOCKED');
  });

  it('history search finds a product removed by an edit', async () => {
    await edit({ lines: [{ lineNo: 1, qtyMilli: 0 }], settlementMode: 'upi' });
    const res = await h.call('GET', '/bills?q=tomato', { device, sid });
    expect(res.json<{ items: { billNo: string }[] }>().items.map((b) => b.billNo)).toEqual([BILL]);
  });

  it('daily_mode_totals puts a refund on the editing day and terminal', async () => {
    const two = await h.pair('POS-02');
    h.clock.advance(24 * 60 * 60_000);
    await h.call('DELETE', '/session', { device, sid });
    const rameshOnTwo = { device: two, sid: await h.signIn(two, 'POS-02', 'ramesh') };
    await edit({ lines: [{ lineNo: 1, qtyMilli: 0 }], settlementMode: 'cash' }, rameshOnTwo);
    const rows = await h.admin
      .selectFrom('sales.daily_mode_totals')
      .selectAll()
      .orderBy('business_date')
      .execute();
    expect(rows).toEqual([
      expect.objectContaining({
        business_date: '2026-12-04',
        terminal_id: fx.terminals['POS-01'],
        mode: 'upi',
        sale_paise: 18_000,
        bill_count: 1,
      }),
      expect.objectContaining({
        business_date: '2026-12-05',
        terminal_id: fx.terminals['POS-02'],
        mode: 'cash',
        refund_paise: 6000,
        net_paise: -6000,
      }),
    ]);
  });
});
