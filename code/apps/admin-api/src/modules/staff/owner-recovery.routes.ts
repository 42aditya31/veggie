import { recoverOwnerPin } from '@vp/admin-contracts';

import { HOUR_MS, OWNER_RECOVERY_RATE_LIMIT_PER_HOUR } from '@/config/constants';
import type { ApiInstance } from '@/shared/api-instance';
import { ownerRecoveryRateLimited } from '@/shared/errors';
import { routePath } from '@/shared/route-path';

import type { OwnerRecoveryService } from './owner-recovery.service';

/**
 * Endpoint #100 (spec 17 §2): public, like sign-in, behind the same CSRF check (`X-VP-Client`
 * and the Admin origin). 3 tries an hour per address, counted before any key check.
 */
export function registerOwnerRecoveryRoutes(app: ApiInstance, service: OwnerRecoveryService): void {
  app.post(
    routePath(recoverOwnerPin),
    {
      schema: {
        body: recoverOwnerPin.request.body,
        response: { 204: recoverOwnerPin.response[204] },
      },
      config: {
        permission: recoverOwnerPin.auth,
        rateLimit: {
          max: OWNER_RECOVERY_RATE_LIMIT_PER_HOUR,
          timeWindow: HOUR_MS,
          keyGenerator: (req) => `owner-recovery-ip:${req.ip}`,
          errorResponseBuilder: () => ownerRecoveryRateLimited(),
        },
      },
    },
    async (req, reply) => {
      await service.recover(req.body, { requestId: req.id, ip: req.ip });
      return reply.code(204).send();
    },
  );
}
