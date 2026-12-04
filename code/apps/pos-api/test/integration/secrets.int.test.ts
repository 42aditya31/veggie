import { randomUUID } from 'node:crypto';

import { createLogger } from '@vp/server-core';
import argon2 from 'argon2';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { argonPinVerifier } from '@/modules/session/pin-verifier';

import {
  type Fixtures,
  type Harness,
  openHarness,
  PAIRING_CODES,
  saleBody,
} from '../helpers/harness';

/** The Admin Backend's Argon2id parameters (04 §E.6), so the hashes are what production stores. */
const hash = (pin: string) =>
  argon2.hash(pin, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });

describe('real Argon2 PIN hashes (06 §F.2)', () => {
  let h: Harness;
  let fx: Fixtures;
  beforeAll(async () => {
    h = await openHarness({ realPins: argonPinVerifier });
  });
  afterAll(async () => {
    await h.close();
  });
  beforeEach(async () => {
    fx = await h.reset();
    await h.admin
      .updateTable('staff.cashiers')
      .set({ pin_hash: await hash('4821') })
      .where('id', '=', fx.cashiers.ramesh)
      .execute();
    await h.admin
      .updateTable('staff.cashiers')
      .set({ pin_hash: 'not-an-argon2-hash' })
      .where('id', '=', fx.cashiers.sunita)
      .execute();
    await h.admin
      .updateTable('staff.cashiers')
      .set({ pin_hash: await hash('5190') })
      .where('id', '=', fx.cashiers.pooja)
      .execute();
    await h.admin
      .updateTable('platform.store_settings')
      .set({ owner_approval_pin_hash: await hash('7305') })
      .execute();
  });

  const signIn = (device: string, cashierCode: string, pin: string) =>
    h.call('POST', '/session', { device, body: { terminalCode: 'POS-01', cashierCode, pin } });

  it('signs in with the right PIN and refuses a wrong one', async () => {
    const device = await h.pair('POS-01');
    expect((await signIn(device, 'CSH-001', '4822')).json()).toMatchObject({
      error: { code: 'WRONG_PIN' },
    });
    expect((await signIn(device, 'CSH-001', '4821')).statusCode).toBe(201);
  });

  it('a malformed stored hash never matches and never fails the request', async () => {
    const res = await signIn(await h.pair('POS-01'), 'CSH-003', '3333');
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: { code: 'WRONG_PIN' } });
  });

  it("the owner's approval PIN approves another cashier's bill edit", async () => {
    const device = await h.pair('POS-01');
    const sid = (await signIn(device, 'CSH-001', '4821')).cookies.find(
      (c) => c.name === 'vp_pos_sid',
    )?.value;
    if (sid === undefined) throw new Error('no session');
    await h.call('POST', '/sales', { device, sid, body: saleBody(fx) });
    const device2 = await h.pair('POS-02');
    const sid2 = (
      await h.call('POST', '/session', {
        device: device2,
        body: { terminalCode: 'POS-02', cashierCode: 'CSH-002', pin: '5190' },
      })
    ).cookies.find((c) => c.name === 'vp_pos_sid')?.value;
    if (sid2 === undefined) throw new Error('no session');
    const pooja = { device: device2, sid: sid2 };
    const res = await h.call('POST', '/bills/VP-C-2627-000001/edits', {
      ...pooja,
      body: {
        expectRev: 1,
        reason: 'wrong_quantity',
        lines: [{ lineNo: 1, qtyMilli: 0 }],
        settlementMode: 'cash',
        approvalPin: '7305',
      },
      headers: { 'idempotency-key': randomUUID() },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ edit: { approvedByName: 'Anil Shah (owner)' } });
  });
});

describe('logs never carry secrets (06 §F.4)', () => {
  const lines: string[] = [];
  let h: Harness;
  let fx: Fixtures;
  beforeAll(async () => {
    // The app's own logger and redaction, at the most verbose level, writing into `lines`.
    const logger = createLogger({ name: 'pos-api', level: 'trace' });
    Reflect.set(logger, pino.symbols.streamSym, {
      write: (line: string) => {
        lines.push(line);
      },
    });
    h = await openHarness({ logger });
  });
  afterAll(async () => {
    await h.close();
  });
  beforeEach(async () => {
    fx = await h.reset();
  });

  it('pairing, sign-in, wrong PINs, a sale, a lookup and an approved edit leave no PIN, token, code or mobile', async () => {
    const device = await h.pair('POS-01');
    await h.call('POST', '/session', {
      device,
      body: { terminalCode: 'POS-01', cashierCode: 'CSH-001', pin: '0042' },
    });
    const sid = await h.signIn(device, 'POS-01', 'ramesh');
    await h.call('POST', '/sales', {
      device,
      sid,
      body: saleBody(fx, { customer: { mobile: '9833344556', name: 'Asha Patil' } }),
    });
    await h.call('GET', '/customers/lookup?digits=33445', { device, sid });
    const pooja = await h.counter('POS-02', 'pooja');
    await h.call('POST', '/bills/VP-C-2627-000001/edits', {
      ...pooja,
      body: {
        expectRev: 1,
        reason: 'wrong_quantity',
        lines: [{ lineNo: 1, qtyMilli: 500 }],
        settlementMode: 'cash',
        approvalPin: '3333',
      },
      headers: { 'idempotency-key': randomUUID() },
    });

    const log = lines.join('');
    expect(lines.length).toBeGreaterThan(5);
    // The requests were logged (by route pattern), so the checks below look at real lines.
    expect(log).toContain('/sales');
    expect(log).toContain('/customers/lookup');
    for (const secret of [
      '"0042"', // the wrong sign-in PIN
      '"1111"', // Ramesh's PIN
      '"3333"', // the approving Manager's PIN
      PAIRING_CODES['POS-01'],
      device,
      sid,
      pooja.device,
      pooja.sid,
      '9833344556',
      'digits=33445',
    ]) {
      expect(log, `log contains ${secret}`).not.toContain(secret);
    }
  });
});
