import {
  createManagerLogin,
  deactivateManager,
  getPermissionMatrix,
  resetManagerPin,
} from '@vp/admin-contracts';

import { PIN_ISSUING_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { StaffService } from './staff.service';

const PIN_ISSUING_LIMIT = { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 };

/**
 * Staff & roles endpoints #83–#86 (04 §C.14), Owner-only. #82 (staff cards) needs the POS view
 * `sales.terminal_live_status` and comes with it.
 */
export function registerStaffRoutes(app: ApiInstance, service: StaffService): void {
  app.get(
    routePath(getPermissionMatrix),
    {
      schema: { response: { 200: getPermissionMatrix.response[200] } },
      config: { permission: getPermissionMatrix.auth },
    },
    () => service.permissionMatrix(),
  );

  app.post(
    routePath(createManagerLogin),
    {
      schema: {
        body: createManagerLogin.request.body,
        response: { 201: createManagerLogin.response[201] },
      },
      config: { permission: createManagerLogin.auth, rateLimit: PIN_ISSUING_LIMIT },
    },
    async (req, reply) =>
      reply.code(201).send(await service.createManager(requireActor(req.actor), req.body)),
  );

  app.post(
    routePath(resetManagerPin),
    {
      schema: {
        params: resetManagerPin.request.params,
        response: { 200: resetManagerPin.response[200] },
      },
      config: { permission: resetManagerPin.auth, rateLimit: PIN_ISSUING_LIMIT },
    },
    (req) => service.resetManagerPin(requireActor(req.actor), req.params.id),
  );

  app.post(
    routePath(deactivateManager),
    {
      schema: {
        params: deactivateManager.request.params,
        response: { 200: deactivateManager.response[200] },
      },
      config: { permission: deactivateManager.auth },
    },
    (req) => service.deactivateManager(requireActor(req.actor), req.params.id),
  );
}
