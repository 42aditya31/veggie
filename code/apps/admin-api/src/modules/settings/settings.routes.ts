import { changeOwnerApprovalPin, getSettings, updateSettings } from '@vp/admin-contracts';

import { OWNER_APPROVAL_PIN_RATE_LIMIT_PER_MINUTE } from '@/config/constants';
import { ifMatchOf, setEtag } from '@/plugins/if-match';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { SettingsService } from './settings.service';

/** Endpoints #87–#89 (04 §C.15). Method, path, schemas and permission come from the contract. */
export function registerSettingsRoutes(app: ApiInstance, service: SettingsService): void {
  app.get(
    routePath(getSettings),
    {
      schema: { response: { 200: getSettings.response[200] } },
      config: { permission: getSettings.auth },
    },
    async (_req, reply) => {
      const settings = await service.get();
      setEtag(reply, settings.version);
      return settings;
    },
  );

  app.patch(
    routePath(updateSettings),
    {
      schema: {
        body: updateSettings.request.body,
        response: { 200: updateSettings.response[200] },
      },
      config: { permission: updateSettings.auth, ifMatch: updateSettings.ifMatch },
    },
    async (req, reply) => {
      const settings = await service.update(requireActor(req.actor), ifMatchOf(req), req.body);
      setEtag(reply, settings.version);
      return settings;
    },
  );

  app.put(
    routePath(changeOwnerApprovalPin),
    {
      schema: {
        body: changeOwnerApprovalPin.request.body,
        response: { 204: changeOwnerApprovalPin.response[204] },
      },
      config: {
        permission: changeOwnerApprovalPin.auth,
        rateLimit: { max: OWNER_APPROVAL_PIN_RATE_LIMIT_PER_MINUTE, timeWindow: 60_000 },
      },
    },
    async (req, reply) => {
      await service.changeOwnerApprovalPin(requireActor(req.actor), req.body);
      return reply.code(204).send();
    },
  );
}
