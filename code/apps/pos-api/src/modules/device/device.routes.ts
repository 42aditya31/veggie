import { getDevice, heartbeat, pairDevice } from '@vp/pos-contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

import { deviceCookie, requireDevice, sessionCookie, setDeviceCookie } from '@/plugins/auth';
import { rateLimitBucket } from '@/plugins/rate-limit';
import { deviceNotPaired } from '@/shared/errors';
import { routePath } from '@/shared/route-path';

import type { DeviceService } from './device.service';

/** #1–#3 (06 §D.2). The pairing code is never logged (06 §F.4). */
export const deviceRoutes =
  (deps: { device: DeviceService }): FastifyPluginCallbackZod =>
  (app, _opts, done) => {
    app.post(
      routePath(pairDevice),
      {
        schema: { body: pairDevice.request.body, response: pairDevice.response },
        config: { auth: 'none', rateLimit: rateLimitBucket('pairing') },
      },
      async (req, reply) => {
        const { response, token } = await deps.device.pair({
          pairingCode: req.body.pairingCode,
          userAgent: (req.headers['user-agent'] ?? 'Unknown browser').slice(0, 300),
          oldDeviceToken: deviceCookie(req),
          requestId: req.id,
        });
        setDeviceCookie(reply, token);
        return reply.code(201).send(response);
      },
    );

    app.get(
      routePath(getDevice),
      { schema: { response: getDevice.response }, config: { auth: 'device' } },
      async (req) => deps.device.config(requireDevice(req)),
    );

    app.post(
      routePath(heartbeat),
      {
        schema: { body: heartbeat.request.body, response: heartbeat.response },
        config: { auth: 'device' },
      },
      async (req) => {
        const token = deviceCookie(req);
        if (token === undefined) throw deviceNotPaired();
        return deps.device.heartbeat({
          device: requireDevice(req),
          deviceToken: token,
          sessionToken: sessionCookie(req),
          appVersion: req.body.appVersion,
        });
      },
    );
    done();
  };
