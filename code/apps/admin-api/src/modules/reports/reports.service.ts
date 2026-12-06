import {
  type DailySalesReport,
  type PaymentModesReport,
  ProductUnit,
  type ReportQuery,
  WastageReason,
  type WastageReport,
} from '@vp/admin-contracts';
import type { Database } from '@vp/database';
import { businessDate } from '@vp/domain';

import type { AdminActor } from '@/shared/actor';
import { addDays, datesBetween, daysBetween, deltaPct, sharePct } from '@/shared/business-days';
import type { Clock } from '@/shared/clock';
import { fieldInvalid } from '@/shared/errors';
import { can } from '@/shared/permissions';
import { type SalesFiguresRepository, total } from '@/shared/repositories/sales-figures.repository';
import { wastageReasonOf } from '@/shared/wastage-reasons';

import type { ReportsRepository } from './reports.repository';

/** The biggest by `key`, the first on a tie (rows come in a fixed order). */
function biggest<T>(rows: readonly T[], key: (row: T) => number): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) => (best === undefined || key(row) > key(best) ? row : best),
    undefined,
  );
}

/** One decimal, as "1.3% of sales". */
const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Reports (04 §C.9 #39–#41): every day of the period, zeros where nothing happened. */
export function createReportsService(d: {
  db: Database;
  repo: ReportsRepository;
  figures: SalesFiguresRepository;
  clock: Clock;
}) {
  /** `to` after today: the UI never asks for it. */
  function checked(query: ReportQuery): ReportQuery {
    if (query.to > businessDate(d.clock.now())) throw fieldInvalid('to', 'Refresh and try again.');
    return query;
  }

  async function salesOf(from: string, to: string) {
    const rows = await d.figures.salesByDay(d.db, from, to);
    return datesBetween(from, to).map((date) => {
      const row = rows.find((r) => r.business_date === date);
      return { date, bills: row?.bills ?? 0, salesPaise: row?.sales ?? 0 };
    });
  }

  return {
    /** #39 */
    async dailySales(query: ReportQuery): Promise<DailySalesReport> {
      const { from, to } = checked(query);
      const days = await salesOf(from, to);
      const bills = total(days, (day) => day.bills);
      const sales = total(days, (day) => day.salesPaise);
      const span = daysBetween(from, to);
      const before = await salesOf(addDays(from, -span), addDays(from, -1));
      const previous = total(before, (day) => day.salesPaise);
      const best = biggest(days, (day) => day.salesPaise);
      const average = (s: number, b: number) => (b === 0 ? null : Math.round(s / b));
      return {
        days: days.map((day) => ({ ...day, averageBillPaise: average(day.salesPaise, day.bills) })),
        totals: { bills, salesPaise: sales, averageBillPaise: average(sales, bills) },
        bestDay:
          best === undefined || best.salesPaise === 0
            ? null
            : { date: best.date, salesPaise: best.salesPaise },
        previousPeriod: { salesPaise: previous, deltaPct: deltaPct(sales, previous) },
      };
    },

    /** #40 */
    async paymentModes(query: ReportQuery): Promise<PaymentModesReport> {
      const { from, to } = checked(query);
      const rows = await d.figures.modesByDay(d.db, from, to);
      const of = (date: string, mode: string) =>
        rows.find((r) => r.business_date === date && r.mode === mode);
      const days = datesBetween(from, to).map((date) => {
        const cash = of(date, 'cash')?.net ?? 0;
        const upi = of(date, 'upi')?.net ?? 0;
        return { date, cashPaise: cash, upiPaise: upi, upiSharePct: sharePct(upi, cash + upi) };
      });
      const cash = total(days, (day) => day.cashPaise);
      const upi = total(days, (day) => day.upiPaise);
      return {
        days,
        totals: {
          cashPaise: cash,
          upiPaise: upi,
          cashSharePct: sharePct(cash, cash + upi),
          upiSharePct: sharePct(upi, cash + upi),
          udhaarGivenPaise: total(
            rows.filter((r) => r.mode === 'credit'),
            (r) => r.sale,
          ),
          splitBills: await d.repo.splitBills(d.db, from, to),
        },
      };
    },

    /** #41. Costs are the owner's (AB-OQ-12, review F-15). */
    async wastage(actor: AdminActor, query: ReportQuery): Promise<WastageReport> {
      const { from, to } = checked(query);
      const showCost = can(actor, 'finance:view_cost_profit');
      const byDay = await d.repo.wastageByDay(d.db, from, to);
      const byProduct = await d.repo.wastageByProduct(d.db, from, to);
      const cost = total(byDay, (r) => r.cost);

      const ids = [...new Set(byProduct.map((r) => r.id))].sort((a, b) => a - b);
      const products = ids
        .map((id) => {
          const rows = byProduct
            .filter((r) => r.id === id)
            .sort((a, b) => a.reason.localeCompare(b.reason));
          const [first] = rows;
          const main = biggest(rows, (r) => r.cost) ?? first;
          if (first === undefined || main === undefined) throw new Error('no wastage rows');
          return {
            productId: id,
            name: first.name,
            unit: ProductUnit.parse(first.unit),
            qtyMilli: total(rows, (r) => r.qty),
            mainReason: wastageReasonOf(main.reason),
            costPaise: total(rows, (r) => r.cost),
          };
        })
        .sort((a, b) => b.costPaise - a.costPaise || a.productId - b.productId);

      const reasons = WastageReason.options.map((reason) => {
        const rows = byProduct.filter((r) => wastageReasonOf(r.reason) === reason);
        return { reason, cost: total(rows, (r) => r.cost), used: rows.length > 0 };
      });
      const topReason = biggest(
        reasons.filter((r) => r.used),
        (r) => r.cost,
      );
      const [top] = products;
      const sales = total(await d.figures.salesByDay(d.db, from, to), (r) => r.sales);

      return {
        days: datesBetween(from, to).map((date) => ({
          date,
          ...(showCost && {
            costPaise: byDay.find((r) => r.business_date === date)?.cost ?? 0,
          }),
        })),
        totals: {
          ...(showCost && {
            costPaise: cost,
            pctOfSales: sales === 0 ? null : round1((cost / sales) * 100),
          }),
          entries: total(byDay, (r) => r.entries),
        },
        topItem:
          top === undefined
            ? null
            : {
                productId: top.productId,
                name: top.name,
                unit: top.unit,
                qtyMilli: top.qtyMilli,
                mainReason: top.mainReason,
              },
        topReason:
          topReason === undefined
            ? null
            : { reason: topReason.reason, sharePct: sharePct(topReason.cost, cost) ?? 0 },
        products: products.map(({ costPaise, ...product }) => ({
          ...product,
          ...(showCost && { costPaise }),
        })),
      };
    },
  };
}

export type ReportsService = ReturnType<typeof createReportsService>;
