import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { connectListener } from '@vp/database';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFileStore } from '@/shared/file-store';

import { testEnvSource } from '../../test/helpers/build-test-app';
import {
  createAdminUser,
  createExpense,
  createProduct,
  expenseCategories,
  productCategories,
} from '../../test/helpers/factories';
import { fixedClock } from '../../test/helpers/fixed-clock';
import { captureLogs } from '../../test/helpers/log-capture';
import { openTestDb, TEST_DATABASE_URL, type TestDb } from '../../test/helpers/test-db';
import { eventRetentionJob } from './event-retention.job';
import { idempotencyCleanupJob } from './idempotency-cleanup.job';
import { orphanFilesJob } from './orphan-files.job';
import { createScheduler, type Job } from './scheduler';
import { sessionCleanupJob } from './session-cleanup.job';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** 05:30 IST on 2 December 2026. */
const NOW = new Date('2026-12-02T00:00:00.000Z');
const clock = fixedClock(NOW.toISOString());
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const { logger } = captureLogs();

let tdb: TestDb;

beforeEach(async () => {
  tdb = await openTestDb();
});

afterEach(async () => {
  vi.useRealTimers();
  await tdb.rollback();
});

/** One run through the scheduler, as the job's timer would start it. */
async function run(job: Job) {
  const logs = captureLogs();
  const scheduler = createScheduler({
    db: tdb.db,
    jobs: [job],
    logger: logs.logger,
    onError: () => undefined,
  });
  const outcome = await scheduler.runOnce(job);
  return { outcome, finished: logs.entries().find((e) => e.msg === 'background job finished') };
}

describe('scheduler (04 §B.8)', () => {
  const job = (lockKey: number, result: Promise<Record<string, number>>): Job => ({
    name: 'test-job',
    everyMs: HOUR,
    lockKey,
    run: vi.fn(() => result),
  });

  it('runs a job under its advisory lock, logs the counts and releases the lock', async () => {
    const { outcome, finished } = await run(job(7_901, Promise.resolve({ deleted: 3 })));

    expect(outcome).toBe('ran');
    expect(finished).toMatchObject({ job: 'test-job', deleted: 3 });
    const other = await connectListener({
      connectionString: TEST_DATABASE_URL,
      applicationName: 'vp-admin-api-test-lock',
    });
    try {
      const lock = await other.query<{ locked: boolean }>(
        'select pg_try_advisory_lock(7901) as locked',
      );
      expect(lock.rows[0]?.locked).toBe(true);
    } finally {
      await other.end();
    }
  });

  it('skips the run while another process holds the lock', async () => {
    const holder = await connectListener({
      connectionString: TEST_DATABASE_URL,
      applicationName: 'vp-admin-api-test-lock',
    });
    try {
      await holder.query('select pg_advisory_lock(7902)');
      const locked = job(7_902, Promise.resolve({ deleted: 1 }));

      expect((await run(locked)).outcome).toBe('locked');
      expect(locked.run).not.toHaveBeenCalled();
    } finally {
      await holder.end(); // ending the session releases its lock
    }
  });

  it('logs and reports a failed run, and runs again on the next tick', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const logs = captureLogs();
    const onError = vi.fn();
    const failing: Job = {
      name: 'failing-job',
      everyMs: HOUR,
      lockKey: 7_903,
      run: () => Promise.reject(new Error('disk full')),
    };
    const scheduler = createScheduler({
      db: tdb.db,
      jobs: [failing],
      logger: logs.logger,
      onError,
    });

    scheduler.start();
    for (const ticks of [1, 2]) {
      vi.advanceTimersByTime(HOUR);
      await vi.waitFor(() => {
        expect(onError).toHaveBeenCalledTimes(ticks);
      });
    }
    await scheduler.stop();

    expect(logs.entries().filter((e) => e.msg === 'background job failed')).toHaveLength(2);
  });
});

describe('event-retention', () => {
  const insertEvent = (createdAt: Date) =>
    tdb.db
      .insertInto('platform.app_events')
      .values({
        type: 'expense.changed',
        source_app: 'admin',
        entity_type: 'expense',
        entity_id: 'EXP-0039',
        created_at: createdAt,
      })
      .returning('seq')
      .executeTakeFirstOrThrow();
  const stillThere = async (seq: number) =>
    (await tdb.db
      .selectFrom('platform.app_events')
      .select('seq')
      .where('seq', '=', seq)
      .executeTakeFirst()) !== undefined;

  it('deletes events older than 30 days in batches, once a day', async () => {
    const old = [
      await insertEvent(ago(31 * DAY)),
      await insertEvent(ago(40 * DAY)),
      await insertEvent(ago(45 * DAY)),
    ];
    const recent = await insertEvent(ago(29 * DAY));
    const job = eventRetentionJob({ clock, batchSize: 2 });

    const { finished } = await run(job);

    for (const event of old) expect(await stillThere(event.seq)).toBe(false);
    expect(await stillThere(recent.seq)).toBe(true);
    expect(Number(finished?.deleted)).toBeGreaterThanOrEqual(3);
    const later = await insertEvent(ago(35 * DAY));
    expect((await run(job)).finished).toBeUndefined();
    expect(await stillThere(later.seq)).toBe(true);
  });

  it('waits until 03:00 IST', async () => {
    const old = await insertEvent(ago(31 * DAY));

    await run(eventRetentionJob({ clock: fixedClock('2026-12-01T20:00:00.000Z') })); // 01:30 IST

    expect(await stillThere(old.seq)).toBe(true);
  });
});

describe('idempotency-cleanup and session-cleanup', () => {
  it('deletes Idempotency-Key records older than 48 h', async () => {
    const user = await createAdminUser(tdb.db);
    const record = (createdAt: Date) =>
      tdb.db
        .insertInto('platform.idempotency_keys')
        .values({
          scope: 'POST /expenses',
          actor_id: user.id,
          key: randomUUID(),
          request_hash: randomBytes(32),
          created_at: createdAt,
        })
        .returning('key')
        .executeTakeFirstOrThrow();
    const old = await record(ago(49 * HOUR));
    const recent = await record(ago(47 * HOUR));

    await run(idempotencyCleanupJob({ clock }));

    const left = await tdb.db
      .selectFrom('platform.idempotency_keys')
      .select('key')
      .where('key', 'in', [old.key, recent.key])
      .execute();
    expect(left.map((r) => r.key)).toEqual([recent.key]);
  });

  it('deletes sessions revoked or expired more than 7 days ago', async () => {
    const user = await createAdminUser(tdb.db);
    const session = (ended: { revokedAt?: Date; expiresAt: Date }) =>
      tdb.db
        .insertInto('platform.admin_sessions')
        .values({
          user_id: user.id,
          token_hash: randomBytes(32),
          expires_at: ended.expiresAt,
          last_seen_at: ago(DAY),
          revoked_at: ended.revokedAt ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    const revokedLongAgo = await session({ revokedAt: ago(8 * DAY), expiresAt: ago(-DAY) });
    const expiredLongAgo = await session({ expiresAt: ago(8 * DAY) });
    const revokedRecently = await session({ revokedAt: ago(6 * DAY), expiresAt: ago(-DAY) });
    const live = await session({ expiresAt: ago(-5 * DAY) });

    await run(sessionCleanupJob({ clock }));

    const left = await tdb.db
      .selectFrom('platform.admin_sessions')
      .select('id')
      .where('id', 'in', [revokedLongAgo.id, expiredLongAgo.id, revokedRecently.id, live.id])
      .orderBy('id')
      .execute();
    expect(left.map((r) => r.id)).toEqual([revokedRecently.id, live.id]);
  });
});

describe('orphan-files', () => {
  const filesDir = path.resolve(testEnvSource.FILES_DIR);
  const written: string[] = [];
  const onDisk = (file: string) =>
    stat(file).then(
      () => true,
      () => false,
    );

  afterEach(async () => {
    await Promise.all(written.splice(0).map((file) => rm(file, { force: true })));
  });

  it('removes uploads no expense uses after 24 h, row then file', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner' });
    const cats = await expenseCategories(tdb.db);
    const upload = async (createdAt: Date) => {
      const storageKey = `expense-photos/test/${randomUUID()}.jpg`;
      const full = path.join(filesDir, storageKey);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, Buffer.from([0xff, 0xd8, 0xff]));
      written.push(full);
      const row = await tdb.db
        .insertInto('platform.files')
        .values({
          storage_key: storageKey,
          mime_type: 'image/jpeg',
          size_bytes: 3,
          sha256: randomBytes(32),
          created_by_user_id: owner.id,
          created_at: createdAt,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { id: row.id, full };
    };
    const orphan = await upload(ago(25 * HOUR));
    const onDeletedExpense = await upload(ago(25 * HOUR));
    const fresh = await upload(ago(23 * HOUR));
    const expense = await createExpense(tdb.db, {
      categoryId: cats.mandi,
      enteredByUserId: owner.id,
      date: '2026-11-30',
      photoFileId: onDeletedExpense.id,
    });
    await tdb.db
      .updateTable('finance.expenses')
      .set({ deleted_at: NOW })
      .where('id', '=', expense.id)
      .execute();

    await run(orphanFilesJob({ clock, files: createFileStore(testEnvSource.FILES_DIR), logger }));

    const left = await tdb.db
      .selectFrom('platform.files')
      .select('id')
      .where('id', 'in', [orphan.id, onDeletedExpense.id, fresh.id])
      .execute();
    expect(left.map((r) => r.id).sort()).toEqual([onDeletedExpense.id, fresh.id].sort());
    expect(await onDisk(orphan.full)).toBe(false);
    expect(await onDisk(onDeletedExpense.full)).toBe(true);
    expect(await onDisk(fresh.full)).toBe(true);
  });

  it('keeps old product photos a product uses, and removes unused ones (spec 16 §3.4)', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner' });
    const product = await createProduct(tdb.db, {
      categoryId: (await productCategories(tdb.db)).vegetables,
    });
    const upload = async () => {
      const storageKey = `product-photos/test/${randomUUID()}.jpg`;
      const full = path.join(filesDir, storageKey);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, Buffer.from([0xff, 0xd8, 0xff]));
      written.push(full);
      const row = await tdb.db
        .insertInto('platform.files')
        .values({
          storage_key: storageKey,
          mime_type: 'image/jpeg',
          size_bytes: 3,
          sha256: randomBytes(32),
          created_by_user_id: owner.id,
          created_at: ago(25 * HOUR),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { id: row.id, full };
    };
    const photo = await upload();
    const thumb = await upload();
    const unused = await upload();
    await tdb.db
      .insertInto('catalog.product_photos')
      .values({
        product_id: product.id,
        position: 0,
        file_id: photo.id,
        thumb_file_id: thumb.id,
        created_by_user_id: owner.id,
      })
      .execute();

    await run(orphanFilesJob({ clock, files: createFileStore(testEnvSource.FILES_DIR), logger }));

    expect(await onDisk(photo.full)).toBe(true);
    expect(await onDisk(thumb.full)).toBe(true);
    expect(await onDisk(unused.full)).toBe(false);
  });

  it('goes on past a file it cannot remove, with a warning', async () => {
    const owner = await createAdminUser(tdb.db, { role: 'owner' });
    const keys: string[] = [];
    for (let n = 0; n < 2; n += 1) {
      const storageKey = `expense-photos/test/${randomUUID()}.jpg`;
      keys.push(storageKey);
      await tdb.db
        .insertInto('platform.files')
        .values({
          storage_key: storageKey,
          mime_type: 'image/jpeg',
          size_bytes: 3,
          sha256: randomBytes(32),
          created_by_user_id: owner.id,
          created_at: ago(25 * HOUR),
        })
        .execute();
    }
    const remove = vi.fn((key: string) =>
      key === keys[0] ? Promise.reject(new Error('EACCES')) : Promise.resolve(),
    );
    const files = { ...createFileStore(testEnvSource.FILES_DIR), remove };
    const logs = captureLogs();

    const { outcome } = await run(orphanFilesJob({ clock, files, logger: logs.logger }));

    expect(outcome).toBe('ran');
    expect(remove.mock.calls.flat()).toEqual(expect.arrayContaining(keys));
    expect(logs.entries().filter((e) => e.level === 40)).toMatchObject([
      { msg: 'unused photo could not be removed from disk', storageKey: keys[0] },
    ]);
  });
});
