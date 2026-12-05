/**
 * Mobile numbers are stored and sent as 10 digits (14 §1, 13 §3). People type them with spaces,
 * "+91" or a leading 0, so every input is reduced to its last 10 digits before it is checked
 * against the 10-digit pattern.
 *
 * Sources: admin/pages/employees-and-salary.md ("last 10 digits of what is typed"),
 * pos/pages/customer-mobile.md ("a customer whose mobile's last 10 digits equal the typed
 * number"), 04 §C.1 (`normaliseMobile`: digits only, last 10).
 *
 * Returns fewer than 10 digits when the input has fewer; validation rejects those.
 */
export function normaliseMobile(input: string): string {
  return input.replace(/\D/g, '').slice(-10);
}

/** A mobile as the screens show it (05 §B.13.3): "+91 98333 44556". */
export function formatMobile(input: string): string {
  const digits = normaliseMobile(input);
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}
