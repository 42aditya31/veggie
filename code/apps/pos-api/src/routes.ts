import type { FastifyInstance } from 'fastify';

import type { Container } from './container';
import { billsRoutes } from './modules/bills/bills.routes';
import { catalogRoutes } from './modules/catalog/catalog.routes';
import { customersRoutes } from './modules/customers/customers.routes';
import { deviceRoutes } from './modules/device/device.routes';
import { editsRoutes } from './modules/edits/edits.routes';
import { eventsRoutes } from './modules/events/events.routes';
import { metaRoutes } from './modules/meta/meta.routes';
import { salesRoutes } from './modules/sales/sales.routes';
import { sessionRoutes } from './modules/session/session.routes';

/** Every feature module under /api/pos/v1 (06 §D.1), after the plugins of 06 §B.2. */
export async function registerRoutes(api: FastifyInstance, c: Container): Promise<void> {
  await api.register(deviceRoutes({ device: c.device }));
  await api.register(sessionRoutes({ sessions: c.sessions }));
  await api.register(catalogRoutes({ catalog: c.catalog }));
  await api.register(customersRoutes({ db: c.db }));
  await api.register(salesRoutes({ sales: c.sales }));
  await api.register(billsRoutes({ bills: c.bills }));
  await api.register(editsRoutes({ edits: c.edits }));
  await api.register(
    eventsRoutes({ hub: c.events.hub, validator: c.validator, hashToken: c.hashToken }),
  );
  await api.register(metaRoutes({ env: c.env, clock: c.clock }));
}
