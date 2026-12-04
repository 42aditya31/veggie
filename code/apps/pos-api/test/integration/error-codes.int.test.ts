import { randomUUID } from 'node:crypto';

import { ERROR_CODES } from '@vp/api-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  CASHIERS,
  type Fixtures,
  type Harness,
  openHarness,
  saleBody,
  deferred,
} from '../helpers/harness';

/**
 * 06 §F.9: every error code in D.3 is exercised, by a test that iterates the code list, with the
 * exact HTTP status and message of D.3 (and the generic codes of 13 §5.1 the POS answers with).
 */
let h: Harness;
let fx: Fixtures;
let ips = 0;

beforeAll(async () => {
  h = await openHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  fx = await h.reset();
});

interface Reply {
  statusCode: number;
  json: () => unknown;
}
const BILL = '/bills/VP-C-2627-000001';
const reduce = { expectRev: 1, reason: 'wrong_quantity', lines: [{ lineNo: 1, qtyMilli: 500 }] };
const key = () => ({ 'idempotency-key': randomUUID() });

/** Ramesh on Counter 1 with bill VP-C-2627-000001 (₹50, 1.25 kg tomato). */
async function rameshWithBill() {
  const ramesh = await h.counter('POS-01', 'ramesh');
  const sale = await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });
  expect(sale.statusCode).toBe(201);
  return ramesh;
}
const signInAs = (device: string, terminal: string, cashier: keyof typeof CASHIERS, pin?: string) =>
  h.call('POST', '/session', {
    device,
    body: {
      terminalCode: terminal,
      cashierCode: CASHIERS[cashier].code,
      pin: pin ?? CASHIERS[cashier].pin,
    },
  });

const D3: Record<string, { status: number; message: string; produce: () => Promise<Reply> }> = {
  TERMINAL_LOCKED: {
    status: 423,
    message: 'This counter is locked by the owner',
    async produce() {
      const device = await h.pair('POS-01');
      await h.admin
        .updateTable('staff.terminals')
        .set({ locked: true })
        .where('code', '=', 'POS-01')
        .execute();
      return signInAs(device, 'POS-01', 'ramesh');
    },
  },
  WRONG_PIN: {
    status: 422,
    message: 'Wrong PIN. Try again.',
    async produce() {
      return signInAs(await h.pair('POS-01'), 'POS-01', 'ramesh', '0000');
    },
  },
  LOCKED: {
    status: 423,
    message: 'Too many tries. Wait 5 minutes or ask the manager.',
    async produce() {
      const device = await h.pair('POS-01');
      for (let i = 0; i < 5; i += 1) await signInAs(device, 'POS-01', 'ramesh', '0000');
      return signInAs(device, 'POS-01', 'ramesh');
    },
  },
  TERMINAL_NOT_PAIRED: {
    status: 403,
    message: 'This device is paired with Counter 1.',
    async produce() {
      return signInAs(await h.pair('POS-01'), 'POS-02', 'ramesh');
    },
  },
  TERMINAL_ASSIGNED_TO_OTHER: {
    status: 409,
    message: 'This counter is assigned to Pooja. Ask the manager.',
    async produce() {
      const device = await h.pair('POS-01');
      await h.admin
        .updateTable('staff.terminals')
        .set({ assigned_cashier_id: fx.cashiers.pooja })
        .where('code', '=', 'POS-01')
        .execute();
      return signInAs(device, 'POS-01', 'ramesh');
    },
  },
  PAIRING_CODE_INVALID: {
    status: 422,
    message: 'This code is wrong or has expired. Ask for a new code.',
    produce: () =>
      h.call('POST', '/device/pairing', { body: { pairingCode: 'ZZZZ2222' }, ip: '10.9.0.1' }),
  },
  PRICE_CHANGED: {
    status: 409,
    message: 'Price of Tomato changed. Check the bill.',
    async produce() {
      const ramesh = await h.counter();
      const lines = [
        { productId: fx.products.tomato, qtyMilli: 1000, unitPricePaise: 3900, entryMode: 'scale' },
      ];
      return h.call('POST', '/sales', {
        ...ramesh,
        body: saleBody(fx, { lines, expectedTotalPaise: 3900 }),
      });
    },
  },
  PRODUCT_UNAVAILABLE: {
    status: 422,
    message: 'Coriander is out of stock',
    async produce() {
      const ramesh = await h.counter();
      const lines = [
        {
          productId: fx.products.coriander,
          qtyMilli: 1000,
          unitPricePaise: 1000,
          entryMode: 'count',
        },
      ];
      return h.call('POST', '/sales', {
        ...ramesh,
        body: saleBody(fx, { lines, expectedTotalPaise: 1000 }),
      });
    },
  },
  PAYMENT_MISMATCH: {
    status: 422,
    message: "Payment doesn't match the total.",
    async produce() {
      return h.call('POST', '/sales', {
        ...(await h.counter()),
        body: saleBody(fx, { expectedTotalPaise: 5100 }),
      });
    },
  },
  BILL_TOTAL_ZERO: {
    status: 422,
    message: 'Bill total is ₹0. Add an item or remove this one.',
    async produce() {
      const lines = [
        { productId: fx.products.tomato, qtyMilli: 1, unitPricePaise: 4000, entryMode: 'scale' },
      ];
      return h.call('POST', '/sales', {
        ...(await h.counter()),
        body: saleBody(fx, { lines, expectedTotalPaise: 0, payment: { mode: 'upi' } }),
      });
    },
  },
  IDEMPOTENCY_KEY_REUSED: {
    status: 409,
    message: 'This request was already used for something else. Try again.',
    async produce() {
      const ramesh = await rameshWithBill();
      await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });
      const headers = key();
      await h.call('POST', `${BILL}/reprints`, { ...ramesh, body: {}, headers });
      return h.call('POST', '/bills/VP-C-2627-000002/reprints', { ...ramesh, body: {}, headers });
    },
  },
  BILL_REVISION_CONFLICT: {
    status: 409,
    message: 'This bill changed on another counter. Showing the latest.',
    async produce() {
      const ramesh = await rameshWithBill();
      return h.call('POST', `${BILL}/edits`, {
        ...ramesh,
        body: { ...reduce, expectRev: 2, settlementMode: 'cash' },
        headers: key(),
      });
    },
  },
  BILL_ALREADY_VOIDED: {
    status: 409,
    message: 'Voided · cannot edit',
    async produce() {
      const sunita = await h.counter('POS-01', 'sunita');
      await h.call('POST', '/sales', { ...sunita, body: saleBody(fx) });
      const voidAll = {
        expectRev: 1,
        reason: 'wrong_quantity',
        lines: [{ lineNo: 1, qtyMilli: 0 }],
        settlementMode: 'cash',
      };
      const voided = await h.call('POST', `${BILL}/edits`, {
        ...sunita,
        body: voidAll,
        headers: key(),
      });
      expect(voided.statusCode).toBe(201);
      return h.call('POST', `${BILL}/edits`, {
        ...sunita,
        body: { ...voidAll, expectRev: 2 },
        headers: key(),
      });
    },
  },
  EDIT_NO_CHANGE: {
    status: 422,
    message: 'No changes yet',
    async produce() {
      const ramesh = await rameshWithBill();
      const body = { ...reduce, lines: [{ lineNo: 1, qtyMilli: 1250 }] };
      return h.call('POST', `${BILL}/edits`, { ...ramesh, body, headers: key() });
    },
  },
  EDIT_ADDS_ITEM: {
    status: 422,
    message: "New items can't be added to a saved bill.",
    async produce() {
      const ramesh = await rameshWithBill();
      const body = { ...reduce, lines: [{ lineNo: 9, qtyMilli: 1000 }], settlementMode: 'cash' };
      return h.call('POST', `${BILL}/edits`, { ...ramesh, body, headers: key() });
    },
  },
  SETTLEMENT_MODE_REQUIRED: {
    status: 422,
    message: 'Pick Refund by or Collect by.',
    async produce() {
      const ramesh = await rameshWithBill();
      return h.call('POST', `${BILL}/edits`, { ...ramesh, body: reduce, headers: key() });
    },
  },
  SETTLEMENT_MODE_NOT_ALLOWED: {
    status: 422,
    message: 'Udhaar is only for bills that used udhaar.',
    async produce() {
      const ramesh = await rameshWithBill();
      return h.call('POST', `${BILL}/edits`, {
        ...ramesh,
        body: { ...reduce, settlementMode: 'credit' },
        headers: key(),
      });
    },
  },
  APPROVAL_REQUIRED: {
    status: 422,
    message: 'Billed by Ramesh. Ask a manager.',
    async produce() {
      await rameshWithBill();
      const pooja = await h.counter('POS-02', 'pooja');
      return h.call('POST', `${BILL}/edits`, {
        ...pooja,
        body: { ...reduce, settlementMode: 'cash' },
        headers: key(),
      });
    },
  },
  APPROVAL_PIN_INVALID: {
    status: 422,
    message: 'Wrong PIN',
    async produce() {
      await rameshWithBill();
      const pooja = await h.counter('POS-02', 'pooja');
      return h.call('POST', `${BILL}/edits`, {
        ...pooja,
        body: { ...reduce, settlementMode: 'cash', approvalPin: '0000' },
        headers: key(),
      });
    },
  },
  BILL_HAS_CUSTOMER: {
    status: 409,
    message: 'This bill already has a customer number.',
    async produce() {
      const ramesh = await rameshWithBill();
      return h.call('POST', `${BILL}/customer`, {
        ...ramesh,
        body: { mobile: '9822211100' },
        headers: key(),
      });
    },
  },
  BUSY_RETRY: {
    status: 503,
    message: 'Something went wrong. Try again.',
    async produce() {
      // B14: another transaction holds the bill number series past the 3 s lock_timeout.
      const ramesh = await h.counter();
      const held = deferred();
      const locked = deferred();
      const holder = h.admin.transaction().execute(async (trx) => {
        await trx
          .selectFrom('platform.number_series')
          .select('next_value')
          .where('series_key', '=', 'VP-C')
          .forUpdate()
          .execute();
        locked.resolve();
        await held.promise;
      });
      await locked.promise;
      const res = await h.call('POST', '/sales', { ...ramesh, body: saleBody(fx) });
      held.resolve();
      await holder;
      expect(await h.admin.selectFrom('sales.bills').selectAll().execute()).toHaveLength(0);
      return res;
    },
  },
};

/** Generic codes (13 §5.1) the POS answers with. */
const GENERIC: Record<string, { status: number; produce: () => Promise<Reply> }> = {
  VALIDATION_FAILED: {
    status: 400,
    produce: async () => h.call('GET', '/customers/lookup?digits=12', await h.counter()),
  },
  DEVICE_NOT_PAIRED: { status: 401, produce: () => h.call('GET', '/session') },
  UNAUTHENTICATED: {
    status: 401,
    produce: async () => h.call('GET', '/bills', { device: await h.pair('POS-01') }),
  },
  NOT_FOUND: {
    status: 404,
    produce: async () => h.call('GET', '/bills/VP-C-2627-999999', await h.counter()),
  },
  RATE_LIMITED: {
    status: 429,
    async produce() {
      // Pairing: 10 tries per 15 minutes per address (06 §F.1).
      ips += 1;
      const ip = `10.99.0.${String(ips)}`;
      let res: Reply | undefined;
      for (let i = 0; i < 11; i += 1) {
        res = await h.call('POST', '/device/pairing', { body: { pairingCode: 'ZZZZ2222' }, ip });
      }
      if (!res) throw new Error('no reply');
      return res;
    },
  },
};

const errorOf = (res: Reply) => {
  const body = res.json();
  return body !== null && typeof body === 'object' && 'error' in body ? body.error : body;
};

describe('D.3 error codes, one by one', () => {
  it.each(Object.entries(D3))('%s', async (code, { status, message, produce }) => {
    expect(ERROR_CODES).toHaveProperty(code, status);
    const res = await produce();
    expect(errorOf(res)).toMatchObject({ code, message });
    expect(res.statusCode).toBe(status);
  });
});

describe('generic codes the POS answers with', () => {
  it.each(Object.entries(GENERIC))('%s', async (code, { status, produce }) => {
    const res = await produce();
    expect(errorOf(res)).toMatchObject({ code });
    expect(res.statusCode).toBe(status);
  });
});
