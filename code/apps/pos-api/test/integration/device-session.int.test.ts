import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createOutboxRepository } from '@/modules/outbox/outbox.repository';
import { closeInvalidSessions } from '@/modules/session/session-closer';
import { createSessionValidator } from '@/modules/session/session-validator';

import {
  CASHIERS,
  type Fixtures,
  type Harness,
  openHarness,
  PAIRING_CODES,
} from '../helpers/harness';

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

const ErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
const errorOf = (res: { json: () => unknown }) => ErrorBody.parse(res.json()).error;
const ReasonPayload = z.object({ reason: z.string() });

describe('POST /device/pairing (C.1)', () => {
  it('pairs with a valid code and sets a 400-day HttpOnly cookie', async () => {
    const res = await h.call('POST', '/device/pairing', { body: { pairingCode: 'k7qm-3xtp' } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      terminal: {
        code: 'POS-01',
        name: 'Counter 1',
        location: 'Main counter · entrance',
        printerWidthMm: 80,
      },
    });
    const cookie = res.cookies.find((c) => c.name === 'vp_pos_device');
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/api/pos',
      maxAge: 34_560_000,
    });
    expect((await h.events('terminal_device.paired')).length).toBe(1);
  });

  it('refuses a used code', async () => {
    await h.pair('POS-01');
    const res = await h.call('POST', '/device/pairing', {
      body: { pairingCode: PAIRING_CODES['POS-01'] },
    });
    expect(res.statusCode).toBe(422);
    expect(errorOf(res)).toMatchObject({
      code: 'PAIRING_CODE_INVALID',
      message: 'This code is wrong or has expired. Ask for a new code.',
    });
  });

  it('refuses a malformed code with the field message', async () => {
    const res = await h.call('POST', '/device/pairing', { body: { pairingCode: 'abc' } });
    expect(res.statusCode).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
  });

  it('needs X-VP-Client on mutations', async () => {
    const res = await h.call('POST', '/device/pairing', {
      body: { pairingCode: PAIRING_CODES['POS-01'] },
      headers: { 'x-vp-client': 'curl' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('a second pairing of the same terminal revokes the first device', async () => {
    const first = await h.pair('POS-01');
    await h.admin
      .insertInto('staff.terminal_pairing_codes')
      .values({
        terminal_id: fx.terminals['POS-01'],
        code_hash: Buffer.from('0'.repeat(64), 'hex'),
        expires_at: new Date('2027-01-01'),
        created_by_user_id: (
          await h.admin.selectFrom('platform.admin_users').select('id').executeTakeFirstOrThrow()
        ).id,
      })
      .execute();
    const { createHash } = await import('node:crypto');
    await h.admin
      .updateTable('staff.terminal_pairing_codes')
      .set({ code_hash: createHash('sha256').update('ABCDEFGH').digest() })
      .where('code_hash', '=', Buffer.from('0'.repeat(64), 'hex'))
      .execute();
    const second = await h.call('POST', '/device/pairing', {
      body: { pairingCode: 'ABCDEFGH' },
      ip: '10.9.9.9',
    });
    expect(second.statusCode).toBe(201);
    const old = await h.call('GET', '/device', { device: first });
    expect(old.statusCode).toBe(401);
    expect(errorOf(old).code).toBe('DEVICE_NOT_PAIRED');
  });
});

describe('GET /device (C.13) and heartbeat (B.9)', () => {
  it('returns the counter configuration without secrets', async () => {
    const device = await h.pair('POS-02');
    const res = await h.call('GET', '/device', { device });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      terminal: { code: 'POS-02', printerWidthMm: 58 },
      shop: {
        name: 'Veggie Point',
        upiId: 'veggiepoint@okaxis',
        gstMode: 'none',
        gstin: null,
        address: 'Shop 4, Market Road\nPune',
      },
    });
  });

  it('an unpaired browser gets 401 DEVICE_NOT_PAIRED', async () => {
    const res = await h.call('GET', '/device');
    expect(res.statusCode).toBe(401);
    expect(errorOf(res).code).toBe('DEVICE_NOT_PAIRED');
  });

  it('heartbeat reports the session state and restores an offline device once', async () => {
    const { device, sid } = await h.counter();
    await h.admin
      .updateTable('sales.terminal_devices')
      .set({ offline_since: new Date('2026-12-04T05:00:00Z') })
      .execute();
    const res = await h.call('POST', '/device/heartbeat', {
      device,
      sid,
      body: { appVersion: '1.0.0' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ session: { state: 'active' }, minClientVersion: '0.0.0' });
    await h.call('POST', '/device/heartbeat', { device, sid, body: { appVersion: '1.0.0' } });
    expect((await h.events('terminal.heartbeat_restored')).length).toBe(1);
  });
});

describe('GET /session/options (C.2)', () => {
  it('lists counters with status and active cashiers, only the own counter selectable', async () => {
    const device = await h.pair('POS-01');
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-02')
      .execute();
    const res = await h.call('GET', '/session/options', { device });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      terminals: { code: string; status: string; selectable: boolean }[];
      cashiers: unknown[];
    }>();
    expect(body.terminals).toEqual([
      expect.objectContaining({ code: 'POS-01', status: 'free', selectable: true }),
      expect.objectContaining({ code: 'POS-02', status: 'locked', selectable: false }),
    ]);
    expect(body.cashiers).toHaveLength(3);
    expect(JSON.stringify(body)).not.toContain('pin');
  });
});

describe('POST /session (C.3)', () => {
  const signIn = (device: string, body: Record<string, unknown>) =>
    h.call('POST', '/session', { device, body });

  it('signs in, writes the activity line and sets a session cookie', async () => {
    const device = await h.pair('POS-01');
    const res = await signIn(device, {
      terminalCode: 'POS-01',
      cashierCode: 'CSH-001',
      pin: '1111',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      terminal: { code: 'POS-01', name: 'Counter 1' },
      cashier: { code: 'CSH-001', shortName: 'Ramesh', role: 'cashier' },
    });
    const cookie = res.cookies.find((c) => c.name === 'vp_pos_sid');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
    expect(cookie?.maxAge).toBeUndefined();
    const [event] = await h.events('terminal_session.changed');
    expect(event?.text).toBe('Ramesh signed in on Counter 1');
  });

  it('checks in the confirmed order with the exact messages', async () => {
    const device = await h.pair('POS-01');
    expect(errorOf(await signIn(device, {})).message).toBe('Pick a counter');
    const other = await signIn(device, { terminalCode: 'POS-02' });
    expect(other.statusCode).toBe(403);
    expect(errorOf(other)).toMatchObject({
      code: 'TERMINAL_NOT_PAIRED',
      message: 'This device is paired with Counter 1.',
    });
    expect(errorOf(await signIn(device, { terminalCode: 'POS-01' })).message).toBe(
      'Pick your name',
    );
    expect(
      errorOf(await signIn(device, { terminalCode: 'POS-01', cashierCode: 'CSH-001', pin: '12' }))
        .message,
    ).toBe('Enter your 4-digit PIN');
    const wrong = await signIn(device, {
      terminalCode: 'POS-01',
      cashierCode: 'CSH-001',
      pin: '0000',
    });
    expect(wrong.statusCode).toBe(422);
    expect(errorOf(wrong)).toMatchObject({ code: 'WRONG_PIN', message: 'Wrong PIN. Try again.' });
  });

  it('refuses a locked counter before the PIN', async () => {
    const device = await h.pair('POS-01');
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();
    const res = await signIn(device, {
      terminalCode: 'POS-01',
      cashierCode: 'CSH-001',
      pin: '0000',
    });
    expect(res.statusCode).toBe(423);
    expect(errorOf(res)).toMatchObject({
      code: 'TERMINAL_LOCKED',
      message: 'This counter is locked by the owner',
    });
  });

  it('refuses a counter assigned to someone else, without using a PIN attempt', async () => {
    const device = await h.pair('POS-01');
    await h.admin
      .updateTable('staff.terminals')
      .set({ assigned_cashier_id: fx.cashiers.pooja })
      .where('code', '=', 'POS-01')
      .execute();
    const res = await signIn(device, {
      terminalCode: 'POS-01',
      cashierCode: 'CSH-001',
      pin: '0000',
    });
    expect(res.statusCode).toBe(409);
    expect(errorOf(res)).toMatchObject({
      code: 'TERMINAL_ASSIGNED_TO_OTHER',
      message: 'This counter is assigned to Pooja. Ask the manager.',
    });
    expect(await h.admin.selectFrom('sales.pin_failures').selectAll().execute()).toHaveLength(0);
  });

  it('locks after 5 wrong PINs in 10 minutes, for 5 minutes, without checking the PIN', async () => {
    const device = await h.pair('POS-01');
    const body = { terminalCode: 'POS-01', cashierCode: 'CSH-001', pin: '0000' };
    for (let i = 0; i < 5; i += 1) expect((await signIn(device, body)).statusCode).toBe(422);
    const locked = await signIn(device, { ...body, pin: CASHIERS.ramesh.pin });
    expect(locked.statusCode).toBe(423);
    expect(errorOf(locked)).toMatchObject({
      code: 'LOCKED',
      message: 'Too many tries. Wait 5 minutes or ask the manager.',
      details: { until: '2026-12-04T06:05:00.000Z' },
    });
    h.clock.advance(5 * 60_000 + 1);
    expect((await signIn(device, { ...body, pin: CASHIERS.ramesh.pin })).statusCode).toBe(201);
  });

  it('takes over the counter and ends the cashier elsewhere (one cashier, one counter)', async () => {
    const one = await h.pair('POS-01');
    const two = await h.pair('POS-02');
    const rameshOnTwo = await h.signIn(two, 'POS-02', 'ramesh');
    const poojaOnOne = await h.signIn(one, 'POS-01', 'pooja');
    await h.signIn(one, 'POS-01', 'ramesh');

    const ended = await h.call('GET', '/session', { device: two, sid: rameshOnTwo });
    expect(ended.statusCode).toBe(401);
    expect(errorOf(ended)).toMatchObject({
      code: 'SESSION_ENDED',
      message: 'Signed in on another counter',
      details: { reason: 'signed_in_elsewhere' },
    });
    const taken = await h.call('GET', '/session', { device: one, sid: poojaOnOne });
    expect(errorOf(taken).details).toEqual({ reason: 'taken_over' });
    const sessionEnded = await h.events('session.ended');
    expect(sessionEnded.map((e) => ReasonPayload.parse(e.payload).reason).sort()).toEqual([
      'signed_in_elsewhere',
      'taken_over',
    ]);
  });
});

describe('session validator (B.7) and sign-out (C.4)', () => {
  it('GET /session restores the session with the edit policy', async () => {
    const { device, sid } = await h.counter();
    const res = await h.call('GET', '/session', { device, sid });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      cashier: { code: 'CSH-001' },
      edit: { limitPaise: 50_000, approverNames: ['Sunita', 'Anil Shah'] },
    });
  });

  it('Admin lock ends the session on the next request with the confirmed message', async () => {
    const { device, sid } = await h.counter();
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();
    const res = await h.call('GET', '/session/summary', { device, sid });
    expect(res.statusCode).toBe(401);
    expect(errorOf(res)).toMatchObject({
      code: 'SESSION_ENDED',
      message: 'Counter locked from the back office',
    });
    expect((await h.events('session.ended')).length).toBe(1);
  });

  it.each([
    ['session_epoch', { session_epoch: 2 }, 'admin_signed_out'],
    ['reassignment', 'pooja', 'reassigned'],
  ] as const)('Admin %s ends the session', async (_name, change, reason) => {
    const { device, sid } = await h.counter();
    await h.admin
      .updateTable('staff.terminals')
      .set(change === 'pooja' ? { assigned_cashier_id: fx.cashiers.pooja } : change)
      .where('code', '=', 'POS-01')
      .execute();
    const res = await h.call('GET', '/session', { device, sid });
    expect(errorOf(res).details).toEqual({ reason });
  });

  it('a disabled cashier is signed out', async () => {
    const { device, sid } = await h.counter();
    await h.admin
      .updateTable('staff.cashiers')
      .set({ active: false })
      .where('code', '=', 'CSH-001')
      .execute();
    const res = await h.call('GET', '/session', { device, sid });
    expect(errorOf(res)).toMatchObject({ details: { reason: 'cashier_disabled' } });
  });

  it('unpairing from Admin answers DEVICE_NOT_PAIRED', async () => {
    const { device, sid } = await h.counter();
    await h.admin
      .updateTable('staff.terminals')
      .set({ device_epoch: 2 })
      .where('code', '=', 'POS-01')
      .execute();
    const res = await h.call('GET', '/session', { device, sid });
    expect(res.statusCode).toBe(401);
    expect(errorOf(res).code).toBe('DEVICE_NOT_PAIRED');
  });

  it('a session cookie of another device is not accepted', async () => {
    const { sid } = await h.counter('POS-01');
    const other = await h.pair('POS-02');
    const res = await h.call('GET', '/session', { device: other, sid });
    expect(res.statusCode).toBe(401);
    expect(errorOf(res).code).toBe('UNAUTHENTICATED');
  });

  it('signs out with the activity line, and is idempotent', async () => {
    const { device, sid } = await h.counter();
    const res = await h.call('DELETE', '/session', { device, sid });
    expect(res.statusCode).toBe(204);
    expect((await h.call('DELETE', '/session', { device, sid })).statusCode).toBe(204);
    const events = await h.events('terminal_session.changed');
    expect(events.map((e) => e.text)).toEqual([
      'Ramesh signed in on Counter 1',
      'Ramesh signed out of Counter 1',
    ]);
    expect((await h.call('GET', '/session', { device, sid })).statusCode).toBe(401);
  });

  it('summary counts only today and previews the next bill number', async () => {
    const { device, sid } = await h.counter();
    const res = await h.call('GET', '/session/summary', { device, sid });
    expect(res.json()).toMatchObject({
      billsToday: 0,
      salesTodayPaise: 0,
      nextBillNoPreview: 'VP-C-2627-000001',
    });
  });
});

describe('GET /meta (C.14)', () => {
  it('needs no device', async () => {
    const res = await h.call('GET', '/meta');
    expect(res.json()).toEqual({
      minClientVersion: '0.0.0',
      serverRelease: 'pos-api@test',
      serverTime: '2026-12-04T06:00:00.000Z',
    });
  });
});

describe('validator race (review PR #2, F-05)', () => {
  it('a change Admin undoes before the lazy close keeps the session open', async () => {
    const device = await h.pair('POS-01');
    const sid = await h.signIn(device, 'POS-01', 'ramesh');
    await h.admin
      .updateTable('staff.terminals')
      .set({ locked: true })
      .where('code', '=', 'POS-01')
      .execute();

    const validator = createSessionValidator({
      db: h.db,
      outbox: createOutboxRepository(),
      clock: h.clock,
      // Admin unlocks the counter between the validator's read and its close.
      close: async (trx, outbox, now, scope) => {
        await h.admin
          .updateTable('staff.terminals')
          .set({ locked: false })
          .where('code', '=', 'POS-01')
          .execute();
        return closeInvalidSessions(trx, outbox, now, scope);
      },
    });
    const result = await validator.check(h.container.hashToken(sid), h.container.hashToken(device));
    expect(result.state).toBe('active');
    expect(await h.events('session.ended')).toHaveLength(0);
  });
});
