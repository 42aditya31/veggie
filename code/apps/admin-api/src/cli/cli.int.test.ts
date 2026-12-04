import { Readable, Writable } from 'node:stream';

import argon2 from 'argon2';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { latestAuditId } from '../../test/helpers/audit';
import { buildTestApp, createTestContainer } from '../../test/helpers/build-test-app';
import { createAdminUser, createCashier } from '../../test/helpers/factories';
import { fixedClock, type TestClock } from '../../test/helpers/fixed-clock';
import { loginCookie } from '../../test/helpers/login';
import { openTestDb, type TestDb } from '../../test/helpers/test-db';
import { runCli } from './run';

let tdb: TestDb;
let auditStart = 0;
let clock: TestClock;

beforeEach(async () => {
  tdb = await openTestDb();
  auditStart = await latestAuditId(tdb.db);
  clock = fixedClock('2026-12-01T08:00:00.000Z');
  // Start without an owner (a developer's database may already have one; this is rolled back).
  await tdb.db
    .updateTable('platform.admin_users')
    .set({ active: false })
    .where('role', '=', 'owner')
    .execute();
});

afterEach(async () => {
  await tdb.rollback();
});

/** Runs the CLI with `lines` as piped input; returns the exit code and what it printed. */
async function cli(argv: string[], lines: string[] = []) {
  const chunks: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  let connected = false;
  const code = await runCli(argv, {
    io: { input: Readable.from(lines.map((l) => `${l}\n`)), output: sink, error: sink },
    connect: () => {
      connected = true;
      const container = createTestContainer({ db: tdb.db, clock });
      return { staff: container.staff, close: () => Promise.resolve() };
    },
  });
  return { code, text: chunks.join(''), connected };
}

const owners = () =>
  tdb.db
    .selectFrom('platform.admin_users')
    .select(['id', 'name', 'mobile', 'pin_hash'])
    .where('role', '=', 'owner')
    .where('active', '=', true)
    .execute();
const settings = () =>
  tdb.db
    .selectFrom('platform.store_settings')
    .select(['owner_approval_pin_hash', 'owner_approver_name'])
    .executeTakeFirstOrThrow();
const audits = (action: string) =>
  tdb.db
    .selectFrom('platform.audit_log')
    .select(['actor_type', 'actor_id', 'entity_type', 'entity_id', 'after'])
    .where('id', '>', auditStart)
    .where('action', '=', action)
    .execute();

const CREATE = ['create-owner', '--name', 'Anil Shah', '--mobile', '+91 60000 55555'];

describe('cli create-owner (04 §D.7)', () => {
  it('creates the owner with both PINs and names them the approver', async () => {
    const { code, text } = await cli(CREATE, ['482913', '482913', '5678', '5678']);

    expect(code).toBe(0);
    expect(text).toContain('✔ Owner Anil Shah (XXXXX55555) created.');
    expect(text).not.toMatch(/482913|5678|6000055555/);
    const [owner, ...others] = await owners();
    expect(others).toEqual([]);
    expect(owner).toMatchObject({ name: 'Anil Shah', mobile: '6000055555' });
    expect(await argon2.verify(owner?.pin_hash ?? '', '482913')).toBe(true);
    const stored = await settings();
    expect(stored.owner_approver_name).toBe('Anil Shah');
    expect(await argon2.verify(stored.owner_approval_pin_hash, '5678')).toBe(true);
    expect(await audits('admin_user.create')).toEqual([
      {
        actor_type: 'system',
        actor_id: null,
        entity_type: 'admin_user',
        entity_id: String(owner?.id),
        after: { name: 'Anil Shah', role: 'owner' },
      },
    ]);
  });

  it('refuses when an active owner exists, before asking for PINs', async () => {
    await createAdminUser(tdb.db, { role: 'owner' });

    const { code, text } = await cli(CREATE, ['482913', '482913', '5678', '5678']);

    expect(code).toBe(1);
    expect(text).toContain(
      'An active owner already exists. To give the owner a new PIN, run reset-owner-pin.',
    );
    expect(text).not.toContain('Owner PIN');
  });

  it('refuses a mobile number that already has a back-office login', async () => {
    const manager = await createAdminUser(tdb.db);

    const { code, text } = await cli(
      ['create-owner', '--name', 'Anil Shah', '--mobile', manager.mobile],
      ['482913', '482913', '5678', '5678'],
    );

    expect(code).toBe(1);
    expect(text).toContain('This mobile number already has a back-office login.');
  });

  it.each([
    [['create-owner', '--mobile', '6000055555'], 'Enter the full name.'],
    [
      ['create-owner', '--name', 'Anil Shah', '--mobile', '12345'],
      'Enter a 10-digit mobile number.',
    ],
  ])('checks the details first: %j', async (argv, message) => {
    const { code, text } = await cli(argv);
    expect(code).toBe(1);
    expect(text).toContain(message);
  });

  it.each([
    [['12345'], 'Enter your 6-digit PIN.'],
    [['482913', '482914'], 'The two PINs are different. Run the command again.'],
    [['482913', '482913', '12'], 'PIN must be 4 digits.'],
    [['482913'], 'The input ended before every PIN was given (one per line).'],
  ])('checks the PINs: %j', async (lines, message) => {
    const { code, text } = await cli(CREATE, lines);
    expect(code).toBe(1);
    expect(text).toContain(message);
    expect(await owners()).toEqual([]);
  });

  it('refuses an approval PIN an active cashier uses', async () => {
    await createCashier(tdb.db, { pin: '5678' });

    const { code, text } = await cli(CREATE, ['482913', '482913', '5678', '5678']);

    expect(code).toBe(1);
    expect(text).toContain('Pick a different PIN. Another cashier uses it.');
    expect(await owners()).toEqual([]);
  });
});

describe('cli reset-owner-pin (04 §D.7, 02 §6.1)', () => {
  it('sets a new PIN, clears the lock and ends every session of the owner', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner', pin: '111111' });
    const app = await buildTestApp({ db: tdb.db, clock });
    const cookie = await loginCookie(app, owner.mobile, '111111');
    await tdb.db
      .updateTable('platform.admin_users')
      .set({ failed_attempts: 3, locked_until: new Date('2026-12-01T08:10:00.000Z') })
      .where('id', '=', owner.id)
      .execute();

    const { code, text } = await cli(['reset-owner-pin'], ['654321', '654321']);

    expect(code).toBe(0);
    expect(text).toContain(`Setting a new PIN for Anil Shah (XXXXX${owner.mobile.slice(-5)}).`);
    expect(text).toContain('✔ New PIN set. 1 signed-in session was ended.');
    const user = await tdb.db
      .selectFrom('platform.admin_users')
      .select(['pin_hash', 'failed_attempts', 'locked_until'])
      .where('id', '=', owner.id)
      .executeTakeFirstOrThrow();
    expect(await argon2.verify(user.pin_hash, '654321')).toBe(true);
    expect(user).toMatchObject({ failed_attempts: 0, locked_until: null });
    const me = await app.inject({ url: '/api/admin/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
    expect(await audits('admin_user.reset_pin')).toMatchObject([
      { actor_type: 'system', entity_id: String(owner.id) },
    ]);
    await app.close();
  });

  it('picks the owner by mobile number when one is given', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner' });
    const manager = await createAdminUser(tdb.db);

    const refused = await cli(['reset-owner-pin', '--mobile', manager.mobile]);
    expect(refused.code).toBe(1);
    expect(refused.text).toContain(
      `No active owner has the mobile number XXXXX${manager.mobile.slice(-5)}.`,
    );

    const reset = await cli(['reset-owner-pin', '--mobile', owner.mobile], ['654321', '654321']);
    expect(reset.code).toBe(0);
    expect(reset.text).toContain('No one was signed in.');
  });

  it('explains when there is no active owner', async () => {
    const { code, text } = await cli(['reset-owner-pin']);
    expect(code).toBe(1);
    expect(text).toContain('There is no active owner. Create one with create-owner.');
  });
});

describe('cli usage', () => {
  it.each([
    [[], 1],
    [['--help'], 0],
    [['launch-rockets'], 1],
    [['create-owner', '--colour', 'green'], 1],
  ])('%j prints the usage without opening the database', async (argv, expected) => {
    const { code, text, connected } = await cli(argv);
    expect(code).toBe(expected);
    expect(text).toContain('Usage:');
    expect(connected).toBe(false);
  });
});
