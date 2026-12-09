import {
  type AttentionItem,
  type AttentionResponse,
  type DashboardRange,
  type DashboardSummaryResponse,
  type MoneyFlowResponse,
  ProductUnit,
  type SalesByHourResponse,
  type TopProductsResponse,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';

import { LOW_STOCK_MILLI } from '@/config/constants';
import type { EmployeesService } from '@/modules/employees/employees.service';
import type { ExpensesService } from '@/modules/expenses/expenses.service';
import type { PricesService } from '@/modules/prices/prices.service';
import type { StockService } from '@/modules/stock/stock.service';
import type { AdminActor } from '@/shared/actor';
import {
  addDays,
  datesBetween,
  deltaPct,
  monthEnd,
  monthStart,
  sharePct,
} from '@/shared/business-days';
import type { Clock } from '@/shared/clock';
import { fieldInvalid } from '@/shared/errors';
import { can } from '@/shared/permissions';
import { type SalesFiguresRepository, total } from '@/shared/repositories/sales-figures.repository';

import type { DashboardRepository } from './dashboard.repository';

interface Period {
  from: string;
  to: string;
}

/**
 * A range's dates and what it is compared with (04 §C.2): today with yesterday; the last 7 days
 * with the 7 before; this month's expenses with day 1 … D of the month before, its sales with
 * nothing.
 */
function periodsOf(range: DashboardRange, today: string) {
  if (range === 'today') {
    const yesterday = { from: addDays(today, -1), to: addDays(today, -1) };
    return { now: { from: today, to: today }, sales: yesterday, expenses: yesterday };
  }
  if (range === 'last_7_days') {
    const before = { from: addDays(today, -13), to: addDays(today, -7) };
    return { now: { from: addDays(today, -6), to: today }, sales: before, expenses: before };
  }
  const start = monthStart(today);
  const previous = monthStart(addDays(start, -1));
  const sameDay = addDays(previous, Number(today.slice(8)) - 1);
  const end = monthEnd(previous);
  return {
    now: { from: start, to: today },
    sales: null,
    expenses: { from: previous, to: sameDay < end ? sameDay : end },
  };
}

const compareOf = (range: DashboardRange) =>
  range === 'today' ? 'yesterday' : range === 'last_7_days' ? 'last_week' : null;

/** The UI never asks for a day after today. */
const LATER_THAN_TODAY = 'Refresh and try again.';

/** The last day (Sunday) of the week a business date falls in. */
function endOfWeek(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + ((7 - day.getUTCDay()) % 7));
  return day.toISOString().slice(0, 10);
}

/** Dashboard (04 §C.2 #4–#8). */
export function createDashboardService(d: {
  db: Database;
  repo: DashboardRepository;
  figures: SalesFiguresRepository;
  prices: PricesService;
  expenses: ExpensesService;
  employees: EmployeesService;
  stock: StockService;
  clock: Clock;
}) {
  const todayOf = (): string => businessDate(d.clock.now());

  async function salesIn(p: Period) {
    const rows = await d.figures.salesByDay(d.db, p.from, p.to);
    return { value: total(rows, (r) => r.sales), bills: total(rows, (r) => r.bills) };
  }

  async function expensesIn(p: Period) {
    const rows = await d.figures.expensesPaidByDay(d.db, p.from, p.to);
    return { value: total(rows, (r) => r.paid), payments: total(rows, (r) => r.payments) };
  }

  function dateOrToday(date: string | undefined): string {
    const today = todayOf();
    if (date !== undefined && date > today) throw fieldInvalid('date', LATER_THAN_TODAY);
    return date ?? today;
  }

  return {
    /** #4: the stat cards, strip, quick actions, payment split and expenses by category. */
    async summary(actor: AdminActor, range: DashboardRange): Promise<DashboardSummaryResponse> {
      const today = todayOf();
      const periods = periodsOf(range, today);
      const showCost = can(actor, 'finance:view_cost_profit');

      const sales = await salesIn(periods.now);
      const salesBefore = periods.sales === null ? null : await salesIn(periods.sales);
      const expenses = await expensesIn(periods.now);
      const expensesBefore = await expensesIn(periods.expenses);
      const catalogue = await d.repo.catalogue(d.db);
      const udhaar = await d.repo.udhaar(d.db);
      const stock = (await d.stock.overview(actor)).kpis;
      const prices = (await d.prices.list(actor, {})).summary;
      const modes = await d.figures.modesByDay(d.db, periods.now.from, periods.now.to);
      const modeTotal = (mode: string, pick: (r: (typeof modes)[number]) => number) =>
        total(
          modes.filter((r) => r.mode === mode),
          pick,
        );
      const cash = modeTotal('cash', (r) => r.net);
      const upi = modeTotal('upi', (r) => r.net);
      const credit = modeTotal('credit', (r) => r.sale);
      const categories = await d.repo.expensesByCategory(d.db, periods.now.from, periods.now.to);

      const owner = async () => {
        const margin = catalogue.price - catalogue.cost;
        const salary = (await d.employees.list(actor, {})).summary.stillToPayPaise ?? 0;
        return {
          estGrossProfit:
            catalogue.price === 0
              ? { valuePaise: 0, gpPct: 0 }
              : {
                  valuePaise: Math.round((sales.value * margin) / catalogue.price),
                  gpPct: Math.round((margin / catalogue.price) * 100),
                },
          strip: {
            salaryStillToPayPaise: salary,
            stockValueAtCostPaise: stock.stockValueAtCostPaise ?? 0,
            wastageTodayPaise: stock.wastageToday.costPaise ?? 0,
          },
        };
      };
      const hidden = showCost ? await owner() : null;

      return {
        range,
        from: periods.now.from,
        to: periods.now.to,
        businessDate: today,
        sales: {
          valuePaise: sales.value,
          bills: sales.bills,
          deltaPct: salesBefore === null ? null : deltaPct(sales.value, salesBefore.value),
          compare: salesBefore === null ? null : compareOf(range),
        },
        expensesPaid: {
          valuePaise: expenses.value,
          payments: expenses.payments,
          deltaPct: deltaPct(expenses.value, expensesBefore.value),
          compareFrom: periods.expenses.from,
          compareTo: periods.expenses.to,
        },
        netCashPaise: sales.value - expenses.value,
        udhaarReceivedPaise: await d.repo.udhaarReceived(d.db, periods.now.from, periods.now.to),
        ...(hidden === null ? {} : { estGrossProfit: hidden.estGrossProfit }),
        strip: {
          averageBillPaise: sales.bills === 0 ? null : Math.round(sales.value / sales.bills),
          udhaarOutstandingPaise: udhaar.outstanding,
          billsToPayPaise: await d.repo.billsToPay(d.db),
          staffAdvancesPaise: await d.repo.staffAdvances(d.db),
          customersWithUdhaar: udhaar.customers,
          ...(hidden === null ? {} : hidden.strip),
        },
        quickActions: {
          costsUpdatedToday: prices.updatedToday,
          productsTotal: prices.total,
          lowStockCount: stock.runningLow.count,
        },
        paymentSplit: {
          cashPaise: cash,
          upiPaise: upi,
          udhaarPaise: credit,
          collectedPaise: cash + upi + credit,
        },
        expensesByCategory: categories.map((c) => ({
          categoryId: c.id,
          name: c.name,
          color: c.color,
          paidPaise: c.paid,
          sharePct: sharePct(c.paid, expenses.value) ?? 0,
        })),
      };
    },

    /** #6: the day's top 5 products. */
    async topProducts(date: string | undefined): Promise<TopProductsResponse> {
      const rows = await d.repo.topProducts(d.db, dateOrToday(date));
      return {
        items: rows.map((r, i) => ({
          rank: i + 1,
          productId: r.id,
          name: r.name,
          unit: ProductUnit.parse(r.unit),
          qtyMilli: r.qty,
          amountPaise: r.amount,
        })),
      };
    },

    /** #7: sales per hour, 7 AM … 8 PM. */
    async salesByHour(date: string | undefined): Promise<SalesByHourResponse> {
      const rows = await d.repo.salesByHour(d.db, date ?? todayOf());
      return {
        slots: Array.from({ length: 14 }, (_, i) => {
          const hour = i + 7;
          return { hour, salesPaise: rows.find((r) => r.hour === hour)?.sales ?? 0 };
        }),
      };
    },

    /** #8: money in and out per day; the window can be longer than the range. */
    async moneyFlow(range: DashboardRange): Promise<MoneyFlowResponse> {
      const today = todayOf();
      const { now } = periodsOf(range, today);
      const from = range === 'this_month' ? now.from : addDays(today, -6);
      const sales = await d.figures.salesByDay(d.db, from, today);
      const paid = await d.figures.expensesPaidByDay(d.db, from, today);
      const days = datesBetween(from, today).map((date) => ({
        date,
        salesPaise: sales.find((r) => r.business_date === date)?.sales ?? 0,
        expensesPaidPaise: paid.find((r) => r.paid_on === date)?.paid ?? 0,
        inRange: date >= now.from,
      }));
      const moneyIn = total(days, (day) => day.salesPaise);
      const moneyOut = total(days, (day) => day.expensesPaidPaise);
      return {
        days,
        totals: {
          moneyInPaise: moneyIn,
          moneyOutPaise: moneyOut,
          leftOverPaise: moneyIn - moneyOut,
        },
      };
    },

    /** #5: what needs attention, in the design's order; a row is there only when it applies. */
    async attention(actor: AdminActor): Promise<AttentionResponse> {
      const today = todayOf();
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
