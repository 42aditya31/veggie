import { PairingCodeResponse, ResetCashierPinResponse } from '@vp/admin-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { pairingCodeHash } from '@/shared/pairing-code';
import { createPinService } from '@/shared/pin';

import { latestAuditId } from '../../../test/helpers/audit';
import { buildTestApp } from '../../../test/helpers/build-test-app';
import { createAdminUser, createCashier, createTerminal } from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

let tdb: TestDb;
let app: FastifyInstance;
let cookie: string;
let auditStart = 0;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  cookie = await loginCookie(app, (await createAdminUser(tdb.db)).mobile); // a Manager may do both
  auditStart = await latestAuditId(tdb.db);
});

afterEach(async () => {
  await app.close();
  await tdb.rollback();
});

const post = (url: string) =>
  app.inject({
    method: 'POST',
    url: `/api/admin/v1${url}`,
    headers: { ...CLIENT_HEADERS, cookie },
  });
const audits = () =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['action', 'entity_id', 'before', 'after'])
    .where('id', '>', auditStart)
    .where('action', 'in', ['terminal.pairing_code', 'cashier.reset_pin'])
    .orderBy('id')
    .execute();
const eventOf = (entityType: string, entityId: string) =>
  tdb.db
    .selectFrom('platform.app_events')
    .select(['type', 'text', 'payload'])
    .where('entity_type', '=', entityType)
    .where('entity_id', '=', entityId)
    .orderBy('seq')
    .execute();

describe('POST /terminals/{code}/pairing-codes (04 #75)', () => {
  it('gives a one-time code for 15 minutes, keeping only its hash', async () => {
    const terminal = await createTerminal(tdb.db);

    const first = await post(`/terminals/${terminal.code}/pairing-codes`);
    const second = await post(`/terminals/${terminal.code}/pairing-codes`);

    expect(first.statusCode).toBe(201);
    expect(first.headers['cache-control']).toBe('no-store');
    const body = PairingCodeResponse.parse(second.json());
    expect(body.expiresAt).toBe('2026-12-02T06:15:00.000Z');
    const rows = await tdb.db
      .selectFrom('staff.terminal_pairing_codes')
      .select(['code_hash', 'expires_at'])
      .where('terminal_id', '=', terminal.id)
      .orderBy('id')
      .execute();
    expect(rows).toHaveLength(2);
    expect(rows[1]?.code_hash).toEqual(pairingCodeHash(body.code));
    // The earlier code ended the moment the second was made.
    expect(rows[0]?.expires_at).toEqual(new Date('2026-12-02T06:00:00.000Z'));
    expect((await eventOf('terminal', terminal.code))[0]).toEqual({
      type: 'terminal.updated',
      text: null,
      payload: {
        terminalCode: terminal.code,
        changes: ['pairing_code'],
        assignedCashierCode: null,
        locked: false,
      },
    });
    // The audit row never holds the code.
    const [entry] = await audits();
    expect(entry?.action).toBe('terminal.pairing_code');
    expect(JSON.stringify(entry)).not.toContain(body.code);
  });

  it('does not exist for an unknown counter', async () => {
    expect((await post('/terminals/POS-99/pairing-codes')).statusCode).toBe(404);
  });
});

describe('POST /cashiers/{code}/pin-reset (04 #81)', () => {
  it('replaces the PIN once, raises its version and says so without the PIN', async () => {
    const cashier = await createCashier(tdb.db, { pin: '1357' });

    const res = await post(`/cashiers/${cashier.code}/pin-reset`);

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = ResetCashierPinResponse.parse(res.json());
    expect(body.cashierCode).toBe(cashier.code);
    const row = await tdb.db
      .selectFrom('staff.cashiers')
      .select(['pin_hash', 'credential_version'])
      .where('id', '=', cashier.id)
      .executeTakeFirstOrThrow();
    const pins = createPinService();
    expect(await pins.verify(row.pin_hash, body.pin)).toBe(true);
    expect(await pins.verify(row.pin_hash, '1357')).toBe(false);
    expect(row.credential_version).toBe(2);
    expect((await eventOf('cashier', cashier.code))[0]).toMatchObject({
      text: `Cashier ${cashier.code} updated`,
      payload: { cashierCode: cashier.code, change: 'pin_reset' },
    });
    expect(await audits()).toEqual([
      { action: 'cashier.reset_pin', entity_id: cashier.code, before: null, after: null },
    ]);
  });

  it('works for a disabled cashier, not for an unknown one', async () => {
    const disabled = await createCashier(tdb.db, { pin: '2468', active: false });

    expect((await post(`/cashiers/${disabled.code}/pin-reset`)).statusCode).toBe(200);
    expect((await post('/cashiers/CSH-404/pin-reset')).statusCode).toBe(404);
  });
});
