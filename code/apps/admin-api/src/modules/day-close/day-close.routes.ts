import { reopenDayClose } from '@vp/admin-contracts';

import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { DayCloseService } from './day-close.service';

/** Day close (04 §C.8): reopening, #38 (the owner only). */
export function registerDayCloseRoutes(app: ApiInstance, service: DayCloseService): void {
  app.post(
    routePath(reopenDayClose),
    {
      schema: {
        params: reopenDayClose.request.params,
        body: reopenDayClose.request.body,
        response: { 200: reopenDayClose.response[200] },
      },
      config: { permission: reopenDayClose.auth },
    },
    (req) => service.reopen(requireActor(req.actor), req.params.date, req.body.reason),
  );
}
