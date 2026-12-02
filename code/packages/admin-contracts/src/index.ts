import type { EndpointContract } from '@vp/api-core';

import { listActivity, streamEvents } from './activity';
import { login, logout, me } from './auth';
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
import { changeOwnerApprovalPin, getSettings, updateSettings } from './settings';
import {
  createManagerLogin,
  deactivateManager,
  getPermissionMatrix,
  resetManagerPin,
} from './staff';

export * from './common';
export * from './activity';
export * from './auth';
export * from './employees';
export * from './expenses';
export * from './payroll';
export * from './settings';
export * from './staff';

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
  getPermissionMatrix,
  createManagerLogin,
  resetManagerPin,
  deactivateManager,
} as const satisfies Record<string, EndpointContract>;
