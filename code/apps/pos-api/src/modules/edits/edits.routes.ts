import { createBillEdit } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { requireActor } from '@/plugins/auth';
import { routePath } from '@/shared/route-path';

import type { EditsService } from './edits.service';

/**
 * #16 (06 §C.11): `Idempotency-Key` through the plugin and also into `bill_edits`, so a retry whose
 * stored answer was lost still replays. The approval PIN is never logged (06 §F.4).
 */
export const editsRoutes =
  (deps: { edits: EditsService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.post(
      routePath(createBillEdit),
      {
        schema: {
          params: createBillEdit.request.params,
          body: createBillEdit.request.body,
          response: createBillEdit.response,
        },
        config: { auth: 'session', idempotency: true },
      },
      async (req, reply) => {
        const key = req.idempotencyKey?.key;
        if (key === undefined) throw new Error('Idempotency-Key missing after the plugin');
        const { response, replayed } = await deps.edits.edit(
          req.params.billNo,
          req.body,
          requireActor(req),
          key,
        );
        return reply.code(replayed ? 200 : 201).send(response);
      },
    );
    done();
  };
