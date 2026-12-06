import { describe, expect, it } from 'vitest';

import {
  CustomerBillsResponse,
  CustomerDetailResponse,
  CustomerLedgerResponse,
  CustomersQuery,
  CustomersResponse,
  DailySalesReport,
  DashboardDateQuery,
  DashboardRangeQuery,
  DashboardSummaryResponse,
  getCustomer,
  getCustomerLedger,
  getDailySalesReport,
  getDashboardSummary,
  getMoneyFlow,
  getPaymentModesReport,
  getSalesByHour,
  getStaffOverview,
  getTopProducts,
  getWastageReport,
  listCustomerBills,
  listCustomers,
  MoneyFlowResponse,
  PaymentModesReport,
  ReportQuery,
  SalesByHourResponse,
  StaffOverviewResponse,
  TopProductsResponse,
  WastageReport,
} from '../src';
import {
  customersFixtures,
  dashboardFixtures,
  reportsFixtures,
  staffFixtures,
} from '../src/fixtures';

describe('customers (04 #26–#29)', () => {
  it('has example data that matches', () => {
    expect(() => CustomersResponse.parse(customersFixtures.list)).not.toThrow();
    expect(() => CustomerDetailResponse.parse(customersFixtures.detail)).not.toThrow();
    expect(() => CustomerLedgerResponse.parse(customersFixtures.ledger)).not.toThrow();
    expect(() => CustomerBillsResponse.parse(customersFixtures.bills)).not.toThrow();
  });

  it('lists by last visit by default and knows three orders', () => {
    expect(CustomersQuery.parse({})).toEqual({ filter: 'all', limit: 50, sort: '-lastSeenAt' });
    expect(CustomersQuery.safeParse({ sort: 'mobile' }).success).toBe(false);
    expect(CustomersQuery.safeParse({ filter: 'due' }).success).toBe(false);
  });

  it('uses customers:view', () => {
    const all = [listCustomers, getCustomer, getCustomerLedger, listCustomerBills];
    expect(all.map((e) => e.auth)).toEqual(Array(4).fill('customers:view'));
  });
});

describe('dashboard (04 #4, #6–#8)', () => {
  it('has example data that matches, the Manager one without ‡ fields', () => {
    expect(() => DashboardSummaryResponse.parse(dashboardFixtures.summaryOwner)).not.toThrow();
    const manager = DashboardSummaryResponse.parse(dashboardFixtures.summaryManager);
    expect(manager).not.toHaveProperty('estGrossProfit');
    expect(Object.keys(manager.strip)).not.toContain('stockValueAtCostPaise');
    expect(() => TopProductsResponse.parse(dashboardFixtures.topProducts)).not.toThrow();
    expect(() => SalesByHourResponse.parse(dashboardFixtures.salesByHour)).not.toThrow();
    expect(() => MoneyFlowResponse.parse(dashboardFixtures.moneyFlow)).not.toThrow();
  });

  it('takes a range (today by default) or a date', () => {
    expect(DashboardRangeQuery.parse({})).toEqual({ range: 'today' });
    expect(DashboardRangeQuery.safeParse({ range: 'year' }).success).toBe(false);
    expect(DashboardDateQuery.safeParse({ date: '2026-13-01' }).success).toBe(false);
  });

  it('uses dashboard:view', () => {
    const all = [getDashboardSummary, getTopProducts, getSalesByHour, getMoneyFlow];
    expect(all.map((e) => e.auth)).toEqual(Array(4).fill('dashboard:view'));
  });
});

describe('reports (04 #39–#41)', () => {
  it('has example data that matches, the Manager wastage without costs', () => {
    expect(() => DailySalesReport.parse(reportsFixtures.dailySales)).not.toThrow();
    expect(() => PaymentModesReport.parse(reportsFixtures.paymentModes)).not.toThrow();
    expect(() => WastageReport.parse(reportsFixtures.wastageOwner)).not.toThrow();
    expect(JSON.stringify(WastageReport.parse(reportsFixtures.wastageManager))).not.toMatch(
      /costPaise|pctOfSales/,
    );
  });

  it('wants from ≤ to, at most 92 days', () => {
    expect(ReportQuery.safeParse(reportsFixtures.query).success).toBe(true);
    expect(ReportQuery.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(false);
    expect(ReportQuery.safeParse({ from: '2026-09-02', to: '2026-12-02' }).success).toBe(true);
    const long = ReportQuery.safeParse({ from: '2026-09-01', to: '2026-12-02' });
    expect(long.error?.issues[0]?.message).toBe('Pick a shorter period.');
    expect(ReportQuery.safeParse({ from: '2026-12-01' }).success).toBe(false);
  });

  it('uses reports:view', () => {
    const all = [getDailySalesReport, getPaymentModesReport, getWastageReport];
    expect(all.map((e) => e.auth)).toEqual(Array(3).fill('reports:view'));
  });
});

describe('staff cards (04 #82)', () => {
  it('has example data that matches, for the owner only', () => {
    expect(() => StaffOverviewResponse.parse(staffFixtures.overview)).not.toThrow();
    expect(getStaffOverview.auth).toBe('staff:manage');
  });
});
