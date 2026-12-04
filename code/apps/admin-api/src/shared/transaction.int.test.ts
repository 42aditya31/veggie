import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openTestDb, type TestDb } from '../../test/helpers/test-db';
import { inTransaction } from './transaction';

const deadlock = () =>
  Object.assign(new pg.DatabaseError('deadlock detected', 0, 'error'), { code: '40P01' });

let tdb: TestDb;

beforeEach(async () => {
  tdb = await openTestDb();
});

afterEach(async () => {
  await tdb.rollback();
});

describe('inTransaction (04 §B.6, 14 §6)', () => {
  it('retries once after a deadlock, the first attempt rolled back', async () => {
    let attempt = 0;

    const result = await inTransaction(tdb.db, async (trx) => {
      attempt += 1;
      await trx
        .insertInto('platform.app_events')
        .values({
          type: 'test.retry',
          source_app: 'admin',
          entity_type: 'test',
          entity_id: String(attempt),
        })
        .execute();
      if (attempt === 1) throw deadlock();
      return 'saved';
    });

    expect(result).toBe('saved');
    const rows = await tdb.db
      .selectFrom('platform.app_events')
      .select('entity_id')
      .where('type', '=', 'test.retry')
      .execute();
    expect(rows.map((r) => r.entity_id)).toEqual(['2']);
  });

  it('gives up after a second deadlock and never retries other errors', async () => {
    const deadlocked = vi.fn(() => Promise.reject(deadlock()));
    await expect(inTransaction(tdb.db, deadlocked)).rejects.toMatchObject({ code: '40P01' });
    expect(deadlocked).toHaveBeenCalledTimes(2);

    const failing = vi.fn(() => Promise.reject(new Error('disk full')));
    await expect(inTransaction(tdb.db, failing)).rejects.toThrow('disk full');
    expect(failing).toHaveBeenCalledTimes(1);
  });
});
