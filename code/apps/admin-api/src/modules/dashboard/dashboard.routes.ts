import { getDashboardAttention } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { DashboardService } from './dashboard.service';

/** Dashboard (04 §C.2): the attention list, #5. */
export function registerDashboardRoutes(app: ApiInstance, service: DashboardService): void {
  app.get(
    routePath(getDashboardAttention),
    {
      schema: { response: { 200: getDashboardAttention.response[200] } },
      config: { permission: getDashboardAttention.auth },
    },
    (req) => service.attention(requireActor(req.actor)),
  );
}
