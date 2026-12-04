import { createDb, type Database } from '@vp/database';
import { captureError, createLogger, type Logger } from '@vp/server-core';

import type { Env } from './config/env';
import {
  idempotencyCleanupJob,
  offlineSweeperJob,
  pinFailureCleanupJob,
  sessionSweepJob,
} from './jobs/pos-jobs';
import { createScheduler } from './jobs/scheduler';
import { createBillsService } from './modules/bills/bills.service';
import { createCatalogService } from './modules/catalog/catalog.service';
import { createDeviceService } from './modules/device/device.service';
import { createEditsService } from './modules/edits/edits.service';
import { createNumberSeriesRepository } from './modules/numbering/number-series.repository';
import { createOutboxRepository } from './modules/outbox/outbox.repository';
import { createSalesService } from './modules/sales/sales.service';
import { createPinGuard } from './modules/session/pin-guard';
import { argonPinVerifier, type PinVerifier } from './modules/session/pin-verifier';
import { createSessionEnder } from './modules/session/session-ender';
import { createSessionValidator } from './modules/session/session-validator';
import { createSessionService } from './modules/session/session.service';
import { createStockRepository } from './modules/stock/stock.repository';
import { createEventHub, createOutboxListener, type PosEvents } from './plugins/sse';
import { type Clock, systemClock } from './shared/clock';
import { createTokenHasher } from './shared/tokens';

export interface ContainerOverrides {
  db?: Database;
  clock?: Clock;
  logger?: Logger;
  pinVerifier?: PinVerifier;
  /** false: no LISTEN connection (tests pump the hub and the ender themselves). */
  listen?: boolean;
}

/**
 * Builds every dependency once with plain factories, no DI container (06 §B.3). Tests use the
 * same wiring with a test database, a fixed clock and, where useful, a fake PIN verifier.
 */
export function createContainer(env: Env, overrides: ContainerOverrides = {}) {
  const logger = overrides.logger ?? createLogger({ name: 'pos-api', level: env.LOG_LEVEL });
  const db =
    overrides.db ??
    createDb({
      connectionString: env.DATABASE_URL,
      applicationName: 'vp-pos-api',
      onConnectionLost: (error) => {
        logger.error({ err: error }, 'database connection lost');
      },
    });
  const clock = overrides.clock ?? systemClock;
  const pinVerifier = overrides.pinVerifier ?? argonPinVerifier;
  const hashToken = createTokenHasher(Buffer.from(env.SESSION_PEPPER, 'base64'));
  const outbox = createOutboxRepository();
  const series = createNumberSeriesRepository();
  const stock = createStockRepository();
  const pinGuard = createPinGuard();
  const validator = createSessionValidator({ db, outbox, clock });

  const device = createDeviceService({ db, outbox, validator, clock, hashToken, env });
  const sessions = createSessionService({
    db,
    outbox,
    series,
    clock,
    pinVerifier,
    pinGuard,
    hashToken,
  });
  const catalog = createCatalogService({ db, clock });
  const sales = createSalesService({ db, outbox, series, stock, clock });
  const bills = createBillsService({ db, outbox, clock });
  const edits = createEditsService({ db, outbox, series, stock, clock, pinVerifier, pinGuard });

  const hub = createEventHub({ db, outbox, clock, logger });
  const ender = createSessionEnder({
    db,
    outbox,
    clock,
    logger,
    onDevicesChanged: () => {
      void hub.revalidate();
    },
  });
  const wake = () => {
    void hub.pump();
    void ender.poll().catch((error: unknown) => {
      logger.error({ err: error }, 'session ender failed');
      captureError(error, { job: 'session-ender' });
    });
  };
  const events: PosEvents = {
    hub,
    ender,
    wake,
    listener:
      overrides.listen === false
        ? null
        : createOutboxListener({ databaseUrl: env.DATABASE_URL, onEvent: wake, logger }),
  };

  const jobs = createScheduler({
    db,
    logger,
    jobs: [
      offlineSweeperJob({ clock, outbox }),
      sessionSweepJob({ clock, outbox }),
      idempotencyCleanupJob({ clock }),
      pinFailureCleanupJob({ clock }),
    ],
    onError: (error, job) => {
      captureError(error, { job: job.name });
    },
  });

  return {
    env,
    logger,
    db,
    clock,
    hashToken,
    validator,
    device,
    sessions,
    catalog,
    sales,
    bills,
    edits,
    events,
    jobs,
  };
}

export type Container = ReturnType<typeof createContainer>;
