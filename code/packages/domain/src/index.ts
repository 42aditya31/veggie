// @vp/domain — pure business calculations (07 §4). Modules are added one per PR (money,
// quantity, bill, pricing, approval, payroll, codes, dates, labels, display, input, mobile), each
// with 100 % line coverage (11 §7.3) and a doc comment naming the product source it implements.
// Changes need the tech lead and both backend leads.
export {
  amountToQtyMilli,
  type ApprovalInput,
  type ApprovalReason,
  billTotals,
  type BillTotals,
  lineAmount,
  needsApproval,
} from './bill';
export { formatSeriesCode, fyCode } from './codes';
export { businessDate, formatDate, formatPayMonth } from './dates';
export { fullName, type Unit, unitLabel, UNITS } from './labels';
export { formatMobile, normaliseMobile } from './mobile';
export { formatInr, formatRupeesPlain, formatSignedInr } from './money';
export { isBigCostChange, priceFromCost } from './pricing';
export { costOfQtyPaise, formatQty, formatQtyNumber } from './quantity';
export {
  advanceInstalmentPaise,
  monthsLeft,
  payStatus,
  type PayStatus,
  type PayStatusInput,
  type PayStatusKind,
} from './payroll';
