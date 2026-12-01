// @vp/domain — pure business calculations (07 §4). Modules are added one per PR (money,
// quantity, bill, pricing, approval, payroll, codes, dates, labels, display, input, mobile), each
// with 100 % line coverage (11 §7.3) and a doc comment naming the product source it implements.
// Changes need the tech lead and both backend leads.
export { formatSeriesCode, fyCode } from './codes';
export { businessDate } from './dates';
export { normaliseMobile } from './mobile';
