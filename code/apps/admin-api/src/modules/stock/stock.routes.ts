import {
  countStock,
  getStockOverview,
  listMismatches,
  listWastage,
  receiveStock,
  recordWastage,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { StockService } from './stock.service';

/** Stock & wastage #20–#25 (04 §C.5). */
export function registerStockRoutes(app: ApiInstance, service: StockService): void {
  app.get(
    routePath(getStockOverview),
    {
      schema: { response: { 200: getStockOverview.response[200] } },
      config: { permission: getStockOverview.auth },
    },
    (req) => service.overview(requireActor(req.actor)),
  );

  app.post(
    routePath(receiveStock),
    {
      schema: { body: receiveStock.request.body, response: { 201: receiveStock.response[201] } },
      config: { permission: receiveStock.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.receive(requireActor(req.actor), req.body)),
  );

  app.post(
    routePath(recordWastage),
    {
      schema: { body: recordWastage.request.body, response: { 201: recordWastage.response[201] } },
      config: { permission: recordWastage.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.recordWastage(requireActor(req.actor), req.body)),
  );

  app.get(
    routePath(listWastage),
    {
      schema: {
        querystring: listWastage.request.query,
        response: { 200: listWastage.response[200] },
      },
      config: { permission: listWastage.auth },
    },
    (req) => service.wastage(requireActor(req.actor), req.query),
  );

  app.get(
    routePath(listMismatches),
    {
      schema: { response: { 200: listMismatches.response[200] } },
      config: { permission: listMismatches.auth },
    },
    () => service.mismatches(),
  );

  app.post(
    routePath(countStock),
    {
      schema: { body: countStock.request.body, response: { 201: countStock.response[201] } },
      config: { permission: countStock.auth, idempotency: true },
    },
    async (req, reply) =>
      reply.code(201).send(await service.count(requireActor(req.actor), req.body)),
  );
}
