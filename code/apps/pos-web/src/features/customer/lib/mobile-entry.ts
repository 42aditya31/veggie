import { MOBILE_NUMBER_PATTERN } from '@vp/api-core';

/** Digits only, leading zeros dropped, at most 10 ([Confirmed] L394). */
export function appendMobileDigit(digits: string, d: string): string {
  if (digits === '' && d === '0') return digits;
  return (digits + d).slice(0, 10);
}

/** "98333 44···": padded with "·", grouped 5 + 5 (05 §C.5.2). */
export function displayMobile(digits: string): string {
  const padded = digits.padEnd(10, '·');
  return `${padded.slice(0, 5)} ${padded.slice(5)}`;
}

export const isValidMobile = (digits: string): boolean => MOBILE_NUMBER_PATTERN.test(digits);
