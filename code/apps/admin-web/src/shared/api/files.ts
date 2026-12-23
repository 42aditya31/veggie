import { type EndpointContract } from '@vp/api-core';
import { type ZodType } from 'zod';

import { env } from '@/config/env';

import { ApiError, NETWORK_MESSAGE } from './api-error';
import { buildUrl, errorFrom, type QueryValue, type ResponseOf, retryAfterSeconds } from './client';

const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

export interface DownloadedFile {
  blob: Blob;
  /** From `Content-Disposition`; null when the server sent none. */
  filename: string | null;
  /** From `X-Total-Count`; null when absent. */
  total: number | null;
}

/**
 * A file download (03 C.14 Export CSV): same headers and errors as `apiRequest`, but the body is
 * kept as a Blob with its server filename and row count.
 */
export async function apiDownload(
  descriptor: EndpointContract,
  opts: { query?: Record<string, QueryValue> } = {},
): Promise<DownloadedFile> {
  const url = buildUrl(descriptor.path, undefined, opts.query);
  const requestId = crypto.randomUUID();
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { 'X-Request-Id': requestId },
    });
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK', message: NETWORK_MESSAGE, requestId });
  }
  if (!res.ok) {
    throw errorFrom(
      res.status,
      readJson(await res.text()),
      retryAfterSeconds(res.headers.get('Retry-After')),
    );
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? null;
  const count = Number(res.headers.get('X-Total-Count'));
  return {
    blob: await res.blob(),
    filename: name,
    total: res.headers.has('X-Total-Count') && Number.isFinite(count) ? count : null,
  };
}

/**
 * A multipart upload with progress (03 C.14 bill photo): XHR so `upload.onprogress` reports
 * 0–100; the answer is parsed with the descriptor's own 201 schema.
 */
export function apiUpload<D extends EndpointContract>(
  descriptor: D,
  field: string,
  file: Blob,
  onProgress: (percent: number) => void,
  /** A resized photo is a nameless Blob; the server reads its type, the name is for logs. */
  filename = 'photo.jpg',
): Promise<ResponseOf<D>> {
  return apiUploadFiles(descriptor, [{ field, file, filename }], onProgress);
}

/** One file of a multipart form. */
export interface UploadPart {
  field: string;
  file: Blob;
  filename: string;
}

/**
 * Several files in one multipart request (spec 16 product photo: `photo` + `thumb`), with
 * progress; `signal` aborts it, which rejects with an `AbortError` DOMException.
 */
export function apiUploadFiles<D extends EndpointContract>(
  descriptor: D,
  parts: readonly UploadPart[],
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<ResponseOf<D>> {
  const url = buildUrl(descriptor.path, undefined, undefined);
  const requestId = crypto.randomUUID();
  const form = new FormData();
  for (const part of parts) form.append(part.field, part.file, part.filename);
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    signal?.addEventListener(
      'abort',
      () => {
        xhr.abort();
      },
      { once: true },
    );
    xhr.onabort = () => {
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
    };
    xhr.open('POST', url.toString());
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Request-Id', requestId);
    xhr.setRequestHeader('X-VP-Client', env.VITE_RELEASE);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => {
      reject(new ApiError({ status: 0, code: 'NETWORK', message: NETWORK_MESSAGE, requestId }));
    };
    xhr.onload = () => {
      const body = readJson(xhr.responseText);
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          errorFrom(xhr.status, body, retryAfterSeconds(xhr.getResponseHeader('Retry-After'))),
        );
        return;
      }
      const schema: ZodType | undefined = descriptor.response[xhr.status];
      const parsed = schema?.safeParse(body);
      if (parsed?.success !== true) {
        reject(
          new ApiError({
            status: xhr.status,
            code: 'CONTRACT_MISMATCH',
            message: NETWORK_MESSAGE,
            requestId,
          }),
        );
        return;
      }
      onProgress(100);
      // Checked: `parsed.data` passed the descriptor's own schema for this 2xx status.
      resolve(parsed.data as ResponseOf<D>);
    };
    xhr.send(form);
  });
}
