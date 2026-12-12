/**
 * What a mobile box keeps as the user types or pastes (03 C.4.1: accepts spaces and "+91"). It
 * stops at 10 digits, or 12 when the text starts with "+91", so a form never sends a different
 * number: `MobileNumberInput` keeps only the last 10 digits. Used by sign-in, and through
 * `index.ts` by Add employee, Edit details and Add manager login.
 */
export function limitMobileDigits(typed: string): string {
  const max = typed.trimStart().startsWith('+91') ? 12 : 10;
  let digits = 0;
  for (let i = 0; i < typed.length; i += 1) {
    if (/\d/.test(typed.charAt(i))) {
      digits += 1;
      if (digits > max) return typed.slice(0, i);
    }
  }
  return typed;
}
