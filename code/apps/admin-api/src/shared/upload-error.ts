import { fileTooLarge, photoMissing } from '@/shared/errors';

/** Multipart parser errors that mean the request has no usable photo file ([Decision]). */
const NOT_A_PHOTO_FORM = new Set([
  'FST_INVALID_MULTIPART_CONTENT_TYPE',
  'FST_FILES_LIMIT',
  'FST_FIELDS_LIMIT',
  'FST_PARTS_LIMIT',
  'FST_PROTO_VIOLATION',
  'FST_MP_PREMATURE_CLOSE',
]);

/**
 * The multipart plugin's errors as the API's own (the error handler would hide them); used by
 * the bill photo (#64) and product photo (#98) uploads.
 */
export function uploadError(error: unknown): Error {
  if (!(error instanceof Error)) return new Error('photo upload failed', { cause: error });
  const code = 'code' in error ? error.code : undefined;
  if (code === 'FST_REQ_FILE_TOO_LARGE') return fileTooLarge();
  if (typeof code === 'string' && NOT_A_PHOTO_FORM.has(code)) return photoMissing();
  return error;
}
