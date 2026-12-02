import { createDb, type Database } from '@vp/database';
import { createLogger, type Logger } from '@vp/server-core';

import type { Env } from './config/env';
import { createActivityRepository } from './modules/activity/activity.repository';
import { createActivityService } from './modules/activity/activity.service';
import { createAuthRepository } from './modules/auth/auth.repository';
import { createAuthService } from './modules/auth/auth.service';
import { createEmployeesRepository } from './modules/employees/employees.repository';
import { createEmployeesService } from './modules/employees/employees.service';
import { createExpensesRepository } from './modules/expenses/expenses.repository';
import { createExpensesService } from './modules/expenses/expenses.service';
import { createPayrollRepository } from './modules/payroll/payroll.repository';
import { createPayrollService } from './modules/payroll/payroll.service';
import { createPosAdminRepository } from './modules/pos-admin/pos-admin.repository';
import { createPosAdminService } from './modules/pos-admin/pos-admin.service';
import { createSettingsRepository } from './modules/settings/settings.repository';
import { createSettingsService } from './modules/settings/settings.service';
import { createStaffRepository } from './modules/staff/staff.repository';
import { createStaffService } from './modules/staff/staff.service';
import { createEventHub, createOutboxListener } from './plugins/sse';
import { type Clock, systemClock } from './shared/clock';
import { createFileStore } from './shared/file-store';
import { createPinService } from './shared/pin';
import { createPinRegistry } from './shared/pin-registry';
import { createAuditRepository } from './shared/repositories/audit.repository';
import { createFilesRepository } from './shared/repositories/files.repository';
import { createNumberSeriesRepository } from './shared/repositories/number-series.repository';
import { createOutboxRepository } from './shared/repositories/outbox.repository';
import { createPinRegistryRepository } from './shared/repositories/pin-registry.repository';

export interface ContainerOverrides {
  db?: Database;
  clock?: Clock;
  logger?: Logger;
  /** false: no LISTEN connection (tests, which pump the event hub themselves). */
  listen?: boolean;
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
  const series = createNumberSeriesRepository();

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
  const posAdmin = createPosAdminService({
    repo: createPosAdminRepository(),
    series,
    pinRegistry,
    pins,
    outbox,
    audit,
  });
  const payroll = createPayrollService({
    db,
    repo: createPayrollRepository(),
    series,
    outbox,
    audit,
    clock,
  });
  const employees = createEmployeesService({
    db,
    repo: createEmployeesRepository(),
    payroll,
    posAdmin,
    series,
    outbox,
    audit,
    clock,
  });

  const expenses = createExpensesService({
    db,
    repo: createExpensesRepository(),
    series,
    outbox,
    audit,
    clock,
    payroll,
    files: createFileStore(env.FILES_DIR),
    fileRecords: createFilesRepository(),
  });

  const activity = createActivityService({ db, repo: createActivityRepository() });
  const hub = createEventHub({ db, outbox, clock, logger });
  const events = {
    hub,
    listener:
      overrides.listen === false
        ? null
        : createOutboxListener({ databaseUrl: env.DATABASE_URL, hub, logger }),
  };

  return {
    env,
    logger,
    db,
    clock,
    auth,
    settings,
    staff,
    employees,
    payroll,
    expenses,
    activity,
    events,
  };
}

export type Container = ReturnType<typeof createContainer>;
