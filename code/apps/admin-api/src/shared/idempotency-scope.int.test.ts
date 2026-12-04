// Review PR #1, F-04: the answer to an Idempotency-Key is saved by the command's own transaction,
// so a payment that committed can always be replayed, even if the server stops right after.
import { randomBytes, randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AdminActor } from '@/shared/actor';
import { ROLE_PERMISSIONS } from '@/shared/permissions';

import { createTestContainer } from '../../test/helpers/build-test-app';
import { createAdminUser, createProduct, productCategories } from '../../test/helpers/factories';
import { fixedClock } from '../../test/helpers/fixed-clock';
import { openTestDb, type TestDb } from '../../test/helpers/test-db';
import { idempotencyScope } from './idempotency-scope';

let tdb: TestDb;

beforeEach(async () => {
  tdb = await openTestDb();
});

afterEach(async () => {
  await tdb.rollback();
});

describe('the answer to an Idempotency-Key (review F-04)', () => {
  it('is saved inside the command, before any response is sent', async () => {
    const container = createTestContainer({
      db: tdb.db,
      clock: fixedClock('2026-12-04T06:00:00.000Z'),
    });
    const user = await createAdminUser(tdb.db, { role: 'owner' });
    const actor: AdminActor = {
      userId: user.id,
      name: user.name,
      role: 'owner',
      permissions: ROLE_PERMISSIONS.owner,
      sessionId: 1,
      requestId: randomUUID(),
    };
    const product = await createProduct(tdb.db, {
      categoryId: (await productCategories(tdb.db)).vegetables,
    });
    const id = { scope: 'POST /stock/receipts', actorId: user.id, key: randomUUID() };
    // What the plugin's begin() writes before the route runs.
    await tdb.db
      .insertInto('platform.idempotency_keys')
      .values({ scope: id.scope, actor_id: id.actorId, key: id.key, request_hash: randomBytes(32) })
      .execute();

    const answer = await idempotencyScope.run(
      { pending: { id, statusCode: 201, saved: false } },
      () => container.stock.receive(actor, { productId: product.id, qtyMilli: 1_000 }),
    );

    const row = await tdb.db
      .selectFrom('platform.idempotency_keys')
      .select(['status_code', 'response_body'])
      .where('key', '=', id.key)
      .executeTakeFirstOrThrow();
    const sent: unknown = JSON.parse(JSON.stringify(answer));
    expect(row).toEqual({ status_code: 201, response_body: sent });
  });
});
