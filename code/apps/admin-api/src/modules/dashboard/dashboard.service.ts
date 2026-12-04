import type { AttentionItem, AttentionResponse } from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';

import { LOW_STOCK_MILLI } from '@/config/constants';
import type { EmployeesService } from '@/modules/employees/employees.service';
import type { ExpensesService } from '@/modules/expenses/expenses.service';
import type { PricesService } from '@/modules/prices/prices.service';
import type { StockService } from '@/modules/stock/stock.service';
import type { AdminActor } from '@/shared/actor';
import type { Clock } from '@/shared/clock';

import type { DashboardRepository } from './dashboard.repository';

/** The last day (Sunday) of the week a business date falls in. */
function endOfWeek(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ((7 - day.getUTCDay()) % 7));
  return day.toISOString().slice(0, 10);
}

/** Dashboard (04 §C.2). So far #5; the sales figures come with the POS bills. */
export function createDashboardService(d: {
  db: Database;
  repo: DashboardRepository;
  prices: PricesService;
  expenses: ExpensesService;
  employees: EmployeesService;
  stock: StockService;
  clock: Clock;
}) {
  return {
    /** #5: what needs attention, in the design's order; a row is there only when it applies. */
    async attention(actor: AdminActor): Promise<AttentionResponse> {
      const today = businessDate(d.clock.now());
      const items: AttentionItem[] = [];

      const { updatedToday, total } = (await d.prices.list(actor, {})).summary;
      if (total > updatedToday)
        items.push({ kind: 'costs_not_entered', count: total - updatedToday });

      const weekEnd = endOfWeek(today);
      const bills = (await d.expenses.unpaidBills()).filter((bill) => bill.dueOn <= weekEnd);
      if (bills.length > 0) {
        items.push({
          kind: 'bills_due_this_week',
          count: bills.length,
          amountPaise: bills.reduce((sum, bill) => sum + bill.amountPaise, 0),
          payees: bills.map((bill) => bill.payee),
        });
      }

      // The salary total is left out of the staff summary for the Manager, so it never shows.
      const { stillToPayPaise = 0, payPeriod } = (await d.employees.list(actor, {})).summary;
      if (stillToPayPaise > 0 && payPeriod) {
        items.push({
          kind: 'salary_still_to_pay',
          amountPaise: stillToPayPaise,
          dueOn: payPeriod.dueOn,
        });
      }

      const mismatches = (await d.stock.mismatches()).items;
      if (mismatches.length > 0) {
        items.push({
          kind: 'stock_mismatches',
          count: mismatches.length,
          productNames: mismatches.map((product) => product.name),
        });
      }

      const low = (await d.stock.overview(actor)).items.filter(
        (item) => item.onHandMilli > 0 && item.onHandMilli <= LOW_STOCK_MILLI,
      );
      if (low.length > 0) {
        items.push({
          kind: 'running_low',
          count: low.length,
          items: low.map((item) => ({
            productId: item.productId,
            name: item.name,
            unit: item.unit,
            onHandMilli: item.onHandMilli,
          })),
        });
      }

      if (!(await d.repo.dayClosed(d.db, today))) {
        items.push({ kind: 'day_not_closed', businessDate: today });
      }
      return { items };
    },
  };
}

export type DashboardService = ReturnType<typeof createDashboardService>;
