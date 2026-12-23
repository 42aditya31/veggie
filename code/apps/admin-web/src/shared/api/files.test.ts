import { exportExpensesCsv, uploadExpensePhoto, uploadProductPhoto } from '@vp/admin-contracts';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { isApiError } from './api-error';
import { apiDownload, apiUpload, apiUploadFiles } from './files';

const API = '*/api/admin/v1';

describe('apiDownload (03 C.14 Export CSV)', () => {
  it('returns the file, its server filename and the row count', async () => {
    let query = '';
    server.use(
      http.get(`${API}/expenses/export.csv`, ({ request }) => {
        query = new URL(request.url).search;
        return new HttpResponse('﻿date,payee\n', {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="veggie-point-expenses-2026-11.csv"',
            'X-Total-Count': '42',
          },
        });
      }),
    );
    const file = await apiDownload(exportExpensesCsv, {
      query: { month: '2026-11', status: 'paid' },
    });
    expect(query).toBe('?month=2026-11&status=paid');
    expect(file.filename).toBe('veggie-point-expenses-2026-11.csv');
    expect(file.total).toBe(42);
    expect(await file.blob.text()).toContain('date,payee');
  });

  it('raises the server error, with Retry-After on 429', async () => {
    server.use(
      http.get(`${API}/expenses/export.csv`, () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Slow down.', requestId: 'r' } },
          { status: 429, headers: { 'Retry-After': '30' } },
        ),
      ),
    );
    const error: unknown = await apiDownload(exportExpensesCsv, { query: {} }).catch(
      (e: unknown) => e,
    );
    expect(
      isApiError(error) && error.code === 'RATE_LIMITED' && error.retryAfterSeconds === 30,
    ).toBe(true);
  });
});

describe('apiUpload (03 C.14 bill photo)', () => {
  it('posts multipart field "photo" and parses the response', async () => {
    let contentType = '';
    let raw = '';
    server.use(
      http.post(`${API}/expense-photos`, async ({ request }) => {
        // jsdom's File cannot go through undici's formData() parser; read the raw body instead.
        contentType = request.headers.get('content-type') ?? '';
        raw = await request.text();
        return HttpResponse.json(
          {
            fileId: '3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b',
            mimeType: 'image/jpeg',
            sizeBytes: 1234,
          },
          { status: 201 },
        );
      }),
    );
    const progress: number[] = [];
    const saved = await apiUpload(
      uploadExpensePhoto,
      'photo',
      new File(['x'], 'bill.jpg', { type: 'image/jpeg' }),
      (p) => progress.push(p),
      'bill.jpg',
    );
    expect(saved.fileId).toBe('3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b');
    expect(contentType).toMatch(/^multipart\/form-data/);
    expect(raw).toContain('name="photo"');
    // The test bridge (jsdom → undici) renames parts to "blob"; the type is what the server checks.
    expect(raw).toContain('Content-Type: image/jpeg');
    expect(progress.at(-1)).toBe(100);
  });

  it('raises the server error (e.g. 413)', async () => {
    server.use(
      http.post(`${API}/expense-photos`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'FILE_TOO_LARGE',
              message: 'This photo is too big. Pick one under 5 MB.',
              requestId: 'r',
            },
          },
          { status: 413 },
        ),
      ),
    );
    const error: unknown = await apiUpload(
      uploadExpensePhoto,
      'photo',
      new File(['x'], 'bill.jpg', { type: 'image/jpeg' }),
      () => undefined,
    ).catch((e: unknown) => e);
    expect(isApiError(error) && error.code === 'FILE_TOO_LARGE').toBe(true);
  });
});

describe('apiUploadFiles (spec 16 product photo)', () => {
  it('posts both files in one form and parses the response', async () => {
    let raw = '';
    server.use(
      http.post(`${API}/product-photos`, async ({ request }) => {
        raw = await request.text();
        return HttpResponse.json(
          {
            fileId: '3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b',
            thumbFileId: '4a2d3b5f-6c7e-4f80-9b1c-2d3e4f5a6b7c',
          },
          { status: 201 },
        );
      }),
    );
    const saved = await apiUploadFiles(
      uploadProductPhoto,
      [
        {
          field: 'photo',
          file: new File(['a'], 'p.jpg', { type: 'image/jpeg' }),
          filename: 'p.jpg',
        },
        {
          field: 'thumb',
          file: new File(['b'], 't.jpg', { type: 'image/jpeg' }),
          filename: 't.jpg',
        },
      ],
      () => undefined,
    );
    expect(saved.thumbFileId).toBe('4a2d3b5f-6c7e-4f80-9b1c-2d3e4f5a6b7c');
    expect(raw).toContain('name="photo"');
    expect(raw).toContain('name="thumb"');
  });

  it('rejects with AbortError when cancelled before it starts', async () => {
    const controller = new AbortController();
    controller.abort();
    const error: unknown = await apiUploadFiles(
      uploadProductPhoto,
      [],
      () => undefined,
      controller.signal,
    ).catch((e: unknown) => e);
    expect(error instanceof DOMException && error.name === 'AbortError').toBe(true);
  });
});
