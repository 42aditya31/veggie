import fastifyMultipart from '@fastify/multipart';
import { ADMIN_API_PREFIX, getProductPhoto, uploadProductPhoto } from '@vp/admin-contracts';

import {
  PRODUCT_PHOTO_MAX_BYTES,
  PRODUCT_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE,
} from '@/config/constants';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';
import { uploadError } from '@/shared/upload-error';

import type { ProductsService } from './products.service';

/** Product photos #98–#99 (spec 16 §3.2). */
export function registerProductPhotoRoutes(app: ApiInstance, service: ProductsService): void {
  // Multipart only in this scope: two files (`photo`, `thumb`), no other fields, 5 MB each.
  void app.register(async (scope) => {
    await scope.register(fastifyMultipart, {
      limits: { fileSize: PRODUCT_PHOTO_MAX_BYTES, files: 2, fields: 0 },
    });
    scope.post(
      routePath(uploadProductPhoto),
      {
        schema: { response: { 201: uploadProductPhoto.response[201] } },
        config: {
          permission: uploadProductPhoto.auth,
          rateLimit: { max: PRODUCT_PHOTO_UPLOAD_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
        },
        // The app's 64 KB JSON limit does not apply to the two files (13 §3).
        bodyLimit: 2 * PRODUCT_PHOTO_MAX_BYTES + 64 * 1024,
      },
      async (req, reply) => {
        const actor = requireActor(req.actor);
        try {
          const photo = await service.uploadPhoto(actor, req.files());
          return await reply
            .code(201)
            .header('location', `${ADMIN_API_PREFIX}/product-photos/${photo.fileId}`)
            .send(photo);
        } catch (error) {
          throw uploadError(error);
        }
      },
    );
  });

  app.get(
    routePath(getProductPhoto),
    {
      schema: { params: getProductPhoto.request.params },
      config: { permission: getProductPhoto.auth },
    },
    async (req, reply) => {
      const photo = await service.photo(requireActor(req.actor), req.params.fileId);
      // A stored file never changes (a new photo is a new file), so browsers may keep it.
      return reply
        .header('content-type', photo.mimeType)
        .header('content-disposition', 'inline')
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'private, max-age=31536000, immutable')
        .header('etag', `"${photo.etag}"`)
        .send(photo.stream);
    },
  );
}
