import { createPairingCode, resetCashierPin } from '@vp/admin-contracts';

import {
  PAIRING_CODE_RATE_LIMIT_PER_MINUTE,
  PIN_ISSUING_RATE_LIMIT_PER_MINUTE,
} from '@/config/constants';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { pairingLogger } from '@/shared/pairing-code';
import { routePath } from '@/shared/route-path';

import type { PosAdminService } from './pos-admin.service';

/** Counters and cashiers (04 §C.13): pairing code #75 and PIN reset #81. Both show a secret once. */
export function registerPosAdminRoutes(app: ApiInstance, service: PosAdminService): void {
  app.post(
    routePath(createPairingCode),
    {
      schema: {
        params: createPairingCode.request.params,
        response: { 201: createPairingCode.response[201] },
      },
      config: {
        permission: createPairingCode.auth,
        rateLimit: { max: PAIRING_CODE_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
      childLoggerFactory: pairingLogger,
    },
    async (req, reply) =>
      reply
        .code(201)
        .send(await service.createPairingCode(requireActor(req.actor), req.params.code)),
  );

  app.post(
    routePath(resetCashierPin),
    {
      schema: {
        params: resetCashierPin.request.params,
        response: { 200: resetCashierPin.response[200] },
      },
      config: {
        permission: resetCashierPin.auth,
        rateLimit: { max: PIN_ISSUING_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    (req) => service.resetCashierPin(requireActor(req.actor), req.params.code),
  );
}
