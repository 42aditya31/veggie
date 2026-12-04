import fastifyMultipart from '@fastify/multipart';
import { ADMIN_API_PREFIX, getExpensePhoto, uploadExpensePhoto } from '@vp/admin-contracts';

import {
  EXPENSE_PHOTO_MAX_BYTES,
  EXPENSE_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE,
} from '@/config/constants';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { fileTooLarge, photoMissing } from '@/shared/errors';
import { routePath } from '@/shared/route-path';

import type { ExpensesService } from './expenses.service';

/** Multipart parser errors that mean the request has no usable `photo` file ([Decision]). */
const NOT_A_PHOTO_FORM = new Set([
  'FST_INVALID_MULTIPART_CONTENT_TYPE',
  'FST_FILES_LIMIT',
  'FST_FIELDS_LIMIT',
  'FST_PARTS_LIMIT',
  'FST_PROTO_VIOLATION',
  'FST_MP_PREMATURE_CLOSE',
]);

/** The multipart plugin's errors as the API's own (the error handler would hide them). */
function uploadError(error: unknown): Error {
  if (!(error instanceof Error)) return new Error('photo upload failed', { cause: error });
  const code = 'code' in error ? error.code : undefined;
  if (code === 'FST_REQ_FILE_TOO_LARGE') return fileTooLarge();
  if (typeof code === 'string' && NOT_A_PHOTO_FORM.has(code)) return photoMissing();
  return error;
}

/** Bill photos #64–#65 (04 §B.11, §E.10). */
export function registerExpensePhotoRoutes(app: ApiInstance, service: ExpensesService): void {
  // Multipart only in this scope: one file, no other fields, at most 5 MB (04 §B.11).
  void app.register(async (scope) => {
    await scope.register(fastifyMultipart, {
      limits: { fileSize: EXPENSE_PHOTO_MAX_BYTES, files: 1, fields: 0 },
    });
    scope.post(
      routePath(uploadExpensePhoto),
      {
        schema: { response: { 201: uploadExpensePhoto.response[201] } },
        config: {
          permission: uploadExpensePhoto.auth,
          rateLimit: { max: EXPENSE_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
        },
        // The app's 64 KB JSON limit does not apply to the photo (13 §3).
        bodyLimit: EXPENSE_PHOTO_MAX_BYTES + 64 * 1024,
      },
      async (req, reply) => {
        const actor = requireActor(req.actor);
        try {
          const part = await req.file();
          if (part?.fieldname !== 'photo') {
            part?.file.resume();
            throw photoMissing();
          }
          const photo = await service.uploadPhoto(actor, part.file);
          return await reply
            .code(201)
            .header('location', `${ADMIN_API_PREFIX}/expense-photos/${photo.fileId}`)
            .send(photo);
        } catch (error) {
          throw uploadError(error);
        }
      },
    );
  });

  app.get(
    routePath(getExpensePhoto),
    {
      schema: { params: getExpensePhoto.request.params },
      config: { permission: getExpensePhoto.auth },
    },
    async (req, reply) => {
      const photo = await service.photo(requireActor(req.actor), req.params.fileId);
      return reply
        .header('content-type', photo.mimeType)
        .header('content-disposition', 'inline')
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'private, max-age=3600')
        .header('etag', `"${photo.etag}"`)
        .send(photo.stream);
    },
  );
}
