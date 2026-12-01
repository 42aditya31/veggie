import { createDb, type Database } from '@vp/database';
import { createLogger, type Logger } from '@vp/server-core';

import type { Env } from './config/env';
import { createAuthRepository } from './modules/auth/auth.repository';
import { createAuthService } from './modules/auth/auth.service';
import { createSettingsRepository } from './modules/settings/settings.repository';
import { createSettingsService } from './modules/settings/settings.service';
import { createStaffRepository } from './modules/staff/staff.repository';
import { createStaffService } from './modules/staff/staff.service';
import { type Clock, systemClock } from './shared/clock';
import { createPinService } from './shared/pin';
import { createPinRegistry } from './shared/pin-registry';
import { createAuditRepository } from './shared/repositories/audit.repository';
import { createOutboxRepository } from './shared/repositories/outbox.repository';
import { createPinRegistryRepository } from './shared/repositories/pin-registry.repository';

export interface ContainerOverrides {
  db?: Database;
  clock?: Clock;
  logger?: Logger;
}

/**
 * Builds every dependency once with plain factories (04 §B.4). Tests use the same wiring with a
 * test database and a fixed clock.
 */
export function createContainer(env: Env, overrides: ContainerOverrides = {}) {
  const logger = overrides.logger ?? createLogger({ name: 'admin-api', level: env.LOG_LEVEL });
  const db =
    overrides.db ??
    createDb({ connectionString: env.DATABASE_URL, applicationName: 'vp-admin-api' });
  const clock = overrides.clock ?? systemClock;
  const audit = createAuditRepository();
  const outbox = createOutboxRepository();
  const pins = createPinService();
  const pinRegistry = createPinRegistry({ repo: createPinRegistryRepository(), pins });

  const auth = createAuthService({
    db,
    repo: createAuthRepository(),
    audit,
    pins,
    clock,
    logger,
    sessionPepper: Buffer.from(env.SESSION_PEPPER, 'base64'),
  });
  const settings = createSettingsService({
    db,
    repo: createSettingsRepository(),
    outbox,
    audit,
    pins,
    pinRegistry,
    clock,
    auth,
  });
  const staff = createStaffService({
    db,
    repo: createStaffRepository(),
    audit,
    pins,
    pinRegistry,
    clock,
  });

  return { env, logger, db, clock, auth, settings, staff };
}

export type Container = ReturnType<typeof createContainer>;
