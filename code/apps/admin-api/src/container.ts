import { createDb, type Database } from '@vp/database';
import { captureError, createLogger, type Logger } from '@vp/server-core';

import type { Env } from './config/env';
import { eventRetentionJob } from './jobs/event-retention.job';
import { idempotencyCleanupJob } from './jobs/idempotency-cleanup.job';
import { orphanFilesJob } from './jobs/orphan-files.job';
import { createScheduler } from './jobs/scheduler';
import { sessionCleanupJob } from './jobs/session-cleanup.job';
import { createActivityRepository } from './modules/activity/activity.repository';
import { createActivityService } from './modules/activity/activity.service';
import { createAuthRepository } from './modules/auth/auth.repository';
import { createAuthService } from './modules/auth/auth.service';
import { createBillsRepository } from './modules/bills/bills.repository';
import { createBillsService } from './modules/bills/bills.service';
import { createCustomersRepository } from './modules/customers/customers.repository';
import { createCustomersService } from './modules/customers/customers.service';
import { createDashboardRepository } from './modules/dashboard/dashboard.repository';
import { createDashboardService } from './modules/dashboard/dashboard.service';
import { createDayCloseRepository } from './modules/day-close/day-close.repository';
import { createDayCloseService } from './modules/day-close/day-close.service';
import { createEmployeesRepository } from './modules/employees/employees.repository';
import { createEmployeesService } from './modules/employees/employees.service';
import { createExpensesRepository } from './modules/expenses/expenses.repository';
import { createExpensesService } from './modules/expenses/expenses.service';
import { createPayrollRepository } from './modules/payroll/payroll.repository';
import { createPayrollService } from './modules/payroll/payroll.service';
import { createPosAdminRepository } from './modules/pos-admin/pos-admin.repository';
import { createPosAdminService } from './modules/pos-admin/pos-admin.service';
import { createPricesRepository } from './modules/prices/prices.repository';
import { createPricesService } from './modules/prices/prices.service';
import { createProductsRepository } from './modules/products/products.repository';
import { createProductsService } from './modules/products/products.service';
import { createReportsRepository } from './modules/reports/reports.repository';
import { createReportsService } from './modules/reports/reports.service';
import { createSettingsRepository } from './modules/settings/settings.repository';
import { createSettingsService } from './modules/settings/settings.service';
import { createOwnerRecoveryRepository } from './modules/staff/owner-recovery.repository';
import { createOwnerRecoveryService } from './modules/staff/owner-recovery.service';
import { createStaffRepository } from './modules/staff/staff.repository';
import { createStaffService } from './modules/staff/staff.service';
import { createStockRepository } from './modules/stock/stock.repository';
import { createStockService } from './modules/stock/stock.service';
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
import { createSalesFiguresRepository } from './shared/repositories/sales-figures.repository';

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
  const logger =
    overrides.logger ?? createLogger({ name: 'admin-api', level: env.LOG_LEVEL, mobileEnd: true });
  const db =
    overrides.db ??
    createDb({
      connectionString: env.DATABASE_URL,
      applicationName: 'vp-admin-api',
      onConnectionLost: (error) => {
        logger.error({ err: error }, 'database connection lost');
      },
      // SQL times, in development only (04 §F.6).
      ...(env.NODE_ENV === 'development'
        ? {
            onQuery: (query: { sql: string; ms: number }) => {
              logger.debug(query, 'query');
            },
          }
        : {}),
    });
  const clock = overrides.clock ?? systemClock;
  const audit = createAuditRepository();
  const outbox = createOutboxRepository();
  const pins = createPinService();
  const pinRegistry = createPinRegistry({ repo: createPinRegistryRepository(), pins });
  const series = createNumberSeriesRepository();
  const files = createFileStore(env.FILES_DIR);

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
  const staffRepo = createStaffRepository();
  const staff = createStaffService({
    db,
    repo: staffRepo,
    audit,
    pins,
    pinRegistry,
    clock,
  });
  const ownerRecovery = createOwnerRecoveryService({
    db,
    repo: createOwnerRecoveryRepository(),
    staff: staffRepo,
    audit,
    pins,
    clock,
    logger,
    keyHash: env.OWNER_RECOVERY_KEY_HASH,
  });
  const posAdmin = createPosAdminService({
    db,
    clock,
    repo: createPosAdminRepository(),
    series,
    pinRegistry,
    pins,
    outbox,
    audit,
  });
  const bills = createBillsService({ db, repo: createBillsRepository(), audit });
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
    staff,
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
    files,
    fileRecords: createFilesRepository(),
  });

  const activity = createActivityService({ db, repo: createActivityRepository() });
  const products = createProductsService({
    db,
    repo: createProductsRepository(),
    outbox,
    audit,
    clock,
    files,
    fileRecords: createFilesRepository(),
  });
  const prices = createPricesService({
    db,
    repo: createPricesRepository(),
    outbox,
    audit,
    clock,
  });
  const stock = createStockService({
    db,
    repo: createStockRepository(),
    outbox,
    audit,
    clock,
  });
  const customers = createCustomersService({
    db,
    repo: createCustomersRepository(),
    series,
    outbox,
    audit,
    clock,
  });
  const figures = createSalesFiguresRepository();
  const dashboard = createDashboardService({
    db,
    repo: createDashboardRepository(),
    figures,
    prices,
    expenses,
    employees,
    stock,
    clock,
  });
  const reports = createReportsService({ db, repo: createReportsRepository(), figures, clock });
  const dayClose = createDayCloseService({
    db,
    repo: createDayCloseRepository(),
    outbox,
    audit,
    clock,
  });
  const hub = createEventHub({ db, outbox, clock, logger });
  const events = {
    hub,
    listener:
      overrides.listen === false
        ? null
        : createOutboxListener({ databaseUrl: env.DATABASE_URL, hub, logger }),
  };

  const jobs = createScheduler({
    db,
    logger,
    jobs: [
      eventRetentionJob({ clock }),
      idempotencyCleanupJob({ clock }),
      sessionCleanupJob({ clock }),
      orphanFilesJob({ clock, files, logger }),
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
    auth,
    settings,
    staff,
    ownerRecovery,
    employees,
    payroll,
    expenses,
    activity,
    products,
    prices,
    stock,
    customers,
    posAdmin,
    bills,
    dashboard,
    reports,
    dayClose,
    events,
    jobs,
  };
}

export type Container = ReturnType<typeof createContainer>;
