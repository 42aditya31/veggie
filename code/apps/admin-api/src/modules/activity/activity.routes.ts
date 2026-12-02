import { listActivity } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { ActivityService } from './activity.service';

/** The activity feed #90 (04 §C.16): any signed-in user. */
export function registerActivityRoutes(app: ApiInstance, service: ActivityService): void {
  app.get(
    routePath(listActivity),
    {
      schema: {
        querystring: listActivity.request.query,
        response: { 200: listActivity.response[200] },
      },
      config: { permission: listActivity.auth },
    },
    (req) => service.list(requireActor(req.actor), req.query),
  );
}
