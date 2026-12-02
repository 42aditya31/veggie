import {
  listPrices,
  previewDailyCosts,
  saveDailyCosts,
  setAvailability,
} from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { PricesService } from './prices.service';

/** Daily costs, prices and availability #9–#12 (04 §C.3). */
export function registerPricesRoutes(app: ApiInstance, service: PricesService): void {
  app.get(
    routePath(listPrices),
    {
      schema: {
        querystring: listPrices.request.query,
        response: { 200: listPrices.response[200] },
      },
      config: { permission: listPrices.auth },
    },
    (req) => service.list(requireActor(req.actor), req.query),
  );

  app.post(
    routePath(previewDailyCosts),
    {
      schema: {
        body: previewDailyCosts.request.body,
        response: { 200: previewDailyCosts.response[200] },
      },
      config: { permission: previewDailyCosts.auth },
    },
    (req) => service.preview(requireActor(req.actor), req.body),
  );

  app.post(
    routePath(saveDailyCosts),
    {
      schema: {
        body: saveDailyCosts.request.body,
        response: { 200: saveDailyCosts.response[200] },
      },
      config: { permission: saveDailyCosts.auth },
    },
    (req) => service.saveDailyCosts(requireActor(req.actor), req.body),
  );

  app.put(
    routePath(setAvailability),
    {
      schema: {
        params: setAvailability.request.params,
        body: setAvailability.request.body,
        response: { 200: setAvailability.response[200] },
      },
      config: { permission: setAvailability.auth },
    },
    (req) => service.setAvailability(requireActor(req.actor), req.params.id, req.body.available),
  );
}
