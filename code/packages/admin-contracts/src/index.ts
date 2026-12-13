import type { EndpointContract } from '@vp/api-core';

import { listActivity, streamEvents } from './activity';
import { login, logout, me, recoverOwnerPin } from './auth';
import { getBill, listBills, reprintBill } from './bills';
import {
  getCustomer,
  getCustomerLedger,
  listCustomerBills,
  listCustomers,
  receiveUdhaarPayment,
} from './customers';
import {
  getDashboardAttention,
  getDashboardSummary,
  getMoneyFlow,
  getSalesByHour,
  getTopProducts,
} from './dashboard';
import {
  approveDayClose,
  getDayClose,
  getPaymentsSummary,
  listUpiReceipts,
  reopenDayClose,
} from './day-close';
import { addEmployee, getEmployee, listEmployees, updateEmployee } from './employees';
import {
  createExpense,
  deleteExpense,
  exportExpensesCsv,
  findExpenseDuplicate,
  getExpense,
  getExpenseBudgets,
  getExpensePhoto,
  getExpensesOverview,
  listExpenseCategories,
  listExpenses,
  markExpensePaid,
  updateExpense,
  updateExpenseBudgets,
  uploadExpensePhoto,
} from './expenses';
import {
  listAdvanceEmployeeOptions,
  listAdvances,
  listPayPeriods,
  listRunningAdvances,
  openPayPeriod,
  payAdvance,
  payEmployee,
  setAdvanceEmi,
} from './payroll';
import {
  assignTerminalCashier,
  createCashier,
  createPairingCode,
  createTerminal,
  disableCashier,
  enableCashier,
  listCashiers,
  listTerminals,
  lockTerminal,
  resetCashierPin,
  signOutTerminal,
  unlockTerminal,
  unpairTerminal,
  updateTerminal,
} from './pos-admin';
import { listPrices, previewDailyCosts, saveDailyCosts, setAvailability } from './prices';
import {
  archiveProduct,
  createProduct,
  getProduct,
  getProductPhoto,
  listCategories,
  listProducts,
  updateMargins,
  updateProduct,
  uploadProductPhoto,
} from './products';
import { getDailySalesReport, getPaymentModesReport, getWastageReport } from './reports';
import { changeOwnerApprovalPin, getSettings, updateSettings } from './settings';
import {
  createManagerLogin,
  deactivateManager,
  getPermissionMatrix,
  getStaffOverview,
  resetManagerPin,
} from './staff';
import {
  countStock,
  getStockOverview,
  listMismatches,
  listWastage,
  receiveStock,
  recordWastage,
} from './stock';

export * from './common';
export * from './activity';
export * from './bills';
export * from './customers';
export * from './pos-admin';
export * from './dashboard';
export * from './day-close';
export * from './auth';
export * from './employees';
export * from './expenses';
export * from './payroll';
export * from './products';
export * from './prices';
export * from './reports';
export * from './settings';
export * from './staff';
export * from './stock';

/**
 * Registry of every Admin API endpoint descriptor, keyed by operation name (13 §1: the contract is
 * merged before the implementation). Each module file (src/<module>.ts, 13 §2.1) defines its
 * endpoints; list them here. The admin-api contract test checks that every entry is registered
 * as a route.
 */
export const adminContracts = {
  login,
  logout,
  me,
  recoverOwnerPin,
  getStockOverview,
  receiveStock,
  recordWastage,
  listWastage,
  listMismatches,
  countStock,
  listPrices,
  previewDailyCosts,
  saveDailyCosts,
  setAvailability,
  listCategories,
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  archiveProduct,
  updateMargins,
  uploadProductPhoto,
  getProductPhoto,
  listEmployees,
  getEmployee,
  addEmployee,
  updateEmployee,
  payEmployee,
  setAdvanceEmi,
  listPayPeriods,
  openPayPeriod,
  payAdvance,
  listAdvances,
  listRunningAdvances,
  listAdvanceEmployeeOptions,
  listExpenseCategories,
  getExpensesOverview,
  listExpenses,
  exportExpensesCsv,
  findExpenseDuplicate,
  getExpense,
  createExpense,
  updateExpense,
  markExpensePaid,
  deleteExpense,
  uploadExpensePhoto,
  getExpensePhoto,
  getExpenseBudgets,
  updateExpenseBudgets,
  getSettings,
  updateSettings,
  changeOwnerApprovalPin,
  listActivity,
  streamEvents,
  listCustomers,
  getCustomer,
  getCustomerLedger,
  listCustomerBills,
  receiveUdhaarPayment,
  listTerminals,
  createTerminal,
  updateTerminal,
  assignTerminalCashier,
  lockTerminal,
  unlockTerminal,
  signOutTerminal,
  createPairingCode,
  unpairTerminal,
  listCashiers,
  createCashier,
  enableCashier,
  disableCashier,
  resetCashierPin,
  listBills,
  getBill,
  reprintBill,
  getDashboardSummary,
  getDashboardAttention,
  getTopProducts,
  getSalesByHour,
  getMoneyFlow,
  getPaymentsSummary,
  listUpiReceipts,
  getDayClose,
  approveDayClose,
  reopenDayClose,
  getDailySalesReport,
  getPaymentModesReport,
  getWastageReport,
  getStaffOverview,
  getPermissionMatrix,
  createManagerLogin,
  resetManagerPin,
  deactivateManager,
} as const satisfies Record<string, EndpointContract>;
