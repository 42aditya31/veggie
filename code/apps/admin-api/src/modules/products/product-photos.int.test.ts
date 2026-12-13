import { randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import { ProductDto, ProductPhotoUploadResponse, ProductsResponse } from '@vp/admin-contracts';
import { ErrorEnvelope } from '@vp/api-core';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp, testEnvSource } from '../../../test/helpers/build-test-app';
import {
  createAdminUser,
  createFile,
  createProduct,
  productCategories,
} from '../../../test/helpers/factories';
import { fixedClock } from '../../../test/helpers/fixed-clock';
import { CLIENT_HEADERS, loginCookie } from '../../../test/helpers/login';
import { openTestDb, type TestDb } from '../../../test/helpers/test-db';

/** Product photos #98–#99 and the `photos` list on #14–#17 (spec 16 §3). */

const BASE = '/api/admin/v1';
const filesDir = path.resolve(testEnvSource.FILES_DIR);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40 * 1024, 7)]);
const THUMB = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4 * 1024, 9)]);
const GIF = Buffer.from('GIF89a-not-allowed');

let tdb: TestDb;
let app: FastifyInstance;
let owner: Awaited<ReturnType<typeof createAdminUser>>;
let ownerCookie: string;
let cats: Awaited<ReturnType<typeof productCategories>>;

beforeEach(async () => {
  tdb = await openTestDb();
  app = await buildTestApp({ db: tdb.db, clock: fixedClock('2026-12-02T06:00:00.000Z') });
  owner = await createAdminUser(tdb.db, { role: 'owner' });
  ownerCookie = await loginCookie(app, owner.mobile);
  cats = await productCategories(tdb.db);
});

afterEach(async () => {
  const rows = await tdb.db
    .selectFrom('platform.files')
    .select('storage_key')
    .where('storage_key', 'like', 'product-photos/%')
    .execute();
  await Promise.all(rows.map((r) => rm(path.resolve(filesDir, r.storage_key), { force: true })));
  await app.close();
  await tdb.rollback();
});

const form = (parts: readonly { name: string; bytes: Buffer }[]) => {
  const boundary = 'vp-product-photo';
  return {
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([
      ...parts.flatMap((p) => [
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"; filename="${p.name}.jpg"\r\n` +
            'Content-Type: image/jpeg\r\n\r\n',
        ),
        p.bytes,
        Buffer.from('\r\n'),
      ]),
      Buffer.from(`--${boundary}--\r\n`),
    ]),
  };
};

const upload = (
  parts: readonly { name: string; bytes: Buffer }[] = [
    { name: 'photo', bytes: JPEG },
    { name: 'thumb', bytes: THUMB },
  ],
  cookie = ownerCookie,
) => {
  const body = form(parts);
  return app.inject({
    method: 'POST',
    url: `${BASE}/product-photos`,
    headers: { ...CLIENT_HEADERS, cookie, ...body.headers },
    payload: body.payload,
  });
};

const uploaded = async (cookie = ownerCookie) => {
  const res = await upload(undefined, cookie);
  expect(res.statusCode).toBe(201);
  return ProductPhotoUploadResponse.parse(res.json());
};

const get = (url: string, cookie = ownerCookie) =>
  app.inject({ method: 'GET', url: `${BASE}${url}`, headers: { cookie } });

const patch = (id: number, version: number, payload: object, cookie = ownerCookie) =>
  app.inject({
    method: 'PATCH',
    url: `${BASE}/products/${String(id)}`,
    headers: { ...CLIENT_HEADERS, cookie, 'if-match': `"${String(version)}"` },
    payload,
  });

const errorOf = (res: LightMyRequestResponse) => ErrorEnvelope.parse(res.json()).error;
const versionOf = (row: { updated_at: Date }) => row.updated_at.getTime();

describe('POST /product-photos (#98)', () => {
  it('stores the picture and the thumbnail under product-photos/', async () => {
    const res = await upload();

    expect(res.statusCode).toBe(201);
    const body = ProductPhotoUploadResponse.parse(res.json());
    expect(res.headers.location).toBe(`${BASE}/product-photos/${body.fileId}`);
    const rows = await tdb.db
      .selectFrom('platform.files')
      .select(['id', 'storage_key', 'size_bytes', 'created_by_user_id'])
      .where('id', 'in', [body.fileId, body.thumbFileId])
      .execute();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.storage_key).toMatch(/^product-photos\/2026\/12\/[0-9a-f-]{36}\.jpg$/);
      expect(row.created_by_user_id).toBe(owner.id);
    }
    const photo = rows.find((r) => r.id === body.fileId);
    expect(photo?.size_bytes).toBe(JPEG.length);
    expect(await readFile(path.resolve(filesDir, photo?.storage_key ?? ''))).toEqual(JPEG);
  });

  it('refuses a form without the thumbnail, and keeps nothing', async () => {
    const before = await tdb.db.selectFrom('platform.files').select('id').execute();

    const res = await upload([{ name: 'photo', bytes: JPEG }]);

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).details).toMatchObject({
      fieldErrors: { photo: 'Pick a photo (JPG or PNG)' },
    });
    expect(await tdb.db.selectFrom('platform.files').select('id').execute()).toHaveLength(
      before.length,
    );
  });

  it('refuses a file that is not a JPEG or PNG', async () => {
    const res = await upload([
      { name: 'photo', bytes: JPEG },
      { name: 'thumb', bytes: GIF },
    ]);

    expect(res.statusCode).toBe(415);
    expect(errorOf(res)).toMatchObject({
      code: 'FILE_TYPE_NOT_ALLOWED',
      message: 'Pick a photo (JPG or PNG)',
    });
  });
});

describe('GET /product-photos/{fileId} (#99)', () => {
  it('serves an unsaved upload only to its uploader, then to everyone once a product uses it', async () => {
    const manager = await createAdminUser(tdb.db);
    const managerCookie = await loginCookie(app, manager.mobile);
    const photo = await uploaded();

    const own = await get(`/product-photos/${photo.fileId}`);
    expect(own.statusCode).toBe(200);
    expect(own.rawPayload).toEqual(JPEG);
    expect(own.headers).toMatchObject({
      'content-type': 'image/jpeg',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    });
    expect((await get(`/product-photos/${photo.fileId}`, managerCookie)).statusCode).toBe(404);

    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });
    expect((await patch(product.id, versionOf(product), { photos: [photo] })).statusCode).toBe(200);

    expect((await get(`/product-photos/${photo.thumbFileId}`, managerCookie)).statusCode).toBe(200);
    expect((await get(`/product-photos/${randomUUID()}`)).statusCode).toBe(404);
  });

  it('never serves a bill photo', async () => {
    const bill = await createFile(tdb.db, { createdByUserId: owner.id });

    expect((await get(`/product-photos/${bill.id}`)).statusCode).toBe(404);
  });
});

describe('the photos list on products (#14–#17)', () => {
  // Versions come from `updated_at` (now()), which is fixed inside the test's one transaction, so
  // the events show what was written.
  it('saves, reorders and removes photos; each change is one event, no change none', async () => {
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const first = await uploaded();
    const second = await uploaded();

    const saved = await patch(product.id, versionOf(product), { photos: [first, second] });
    expect(saved.statusCode).toBe(200);
    const afterSave = ProductDto.parse(saved.json());
    expect(afterSave.photos).toEqual([first, second]);

    const list = ProductsResponse.parse((await get('/products')).json());
    expect(list.items.find((p) => p.id === product.id)?.photos).toEqual([first, second]);

    const reordered = await patch(product.id, afterSave.version, { photos: [second, first] });
    expect(ProductDto.parse(reordered.json()).photos).toEqual([second, first]);

    const sameAgain = await patch(product.id, ProductDto.parse(reordered.json()).version, {
      photos: [second, first],
    });
    expect(sameAgain.statusCode).toBe(200);

    const cleared = await patch(product.id, ProductDto.parse(sameAgain.json()).version, {
      photos: [],
    });
    expect(ProductDto.parse(cleared.json()).photos).toEqual([]);

    const events = await tdb.db
      .selectFrom('platform.app_events')
      .select(['type', 'payload'])
      .where('entity_type', '=', 'product')
      .where('entity_id', '=', String(product.id))
      .execute();
    expect(events).toHaveLength(3);
    expect(events.every((e) => e.type === 'product.updated')).toBe(true);
  });

  it("refuses someone else's unsaved upload and a photo another product uses", async () => {
    const manager = await createAdminUser(tdb.db);
    const managerCookie = await loginCookie(app, manager.mobile);
    const managers = await uploaded(managerCookie);
    const tomato = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const onion = await createProduct(tdb.db, { categoryId: cats.vegetables });

    const notMine = await patch(tomato.id, versionOf(tomato), { photos: [managers] });
    expect(notMine.statusCode).toBe(400);
    expect(errorOf(notMine).details).toMatchObject({
      fieldErrors: { photos: 'Add the photos again.' },
    });

    const mine = await uploaded();
    expect((await patch(tomato.id, versionOf(tomato), { photos: [mine] })).statusCode).toBe(200);
    const taken = await patch(onion.id, versionOf(onion), { photos: [mine] });
    expect(taken.statusCode).toBe(400);
  });

  it('lets the Manager change photos (products:edit_details)', async () => {
    const manager = await createAdminUser(tdb.db);
    const managerCookie = await loginCookie(app, manager.mobile);
    const product = await createProduct(tdb.db, { categoryId: cats.vegetables });
    const photo = await uploaded(managerCookie);

    const res = await patch(product.id, versionOf(product), { photos: [photo] }, managerCookie);

    expect(res.statusCode).toBe(200);
    expect(ProductDto.parse(res.json()).photos).toEqual([photo]);
  });

  it('creates a product with its photos', async () => {
    const photo = await uploaded();

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/products`,
      headers: { ...CLIENT_HEADERS, cookie: ownerCookie },
      payload: {
        name: 'Brinjal',
        costPaise: 3_000,
        marginPct: 30,
        categoryId: cats.vegetables,
        unit: 'kg',
        trackStock: false,
        photos: [photo],
      },
    });

    expect(res.statusCode).toBe(201);
    expect(ProductDto.parse(res.json()).photos).toEqual([photo]);
  });
});
