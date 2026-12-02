/** "XXXXX" and the last 5 digits: how logs and command output show a mobile number (04 §E.11). */
export const maskMobile = (mobile: string): string => `XXXXX${mobile.slice(-5)}`;

/** "₹19,500" in a sentence as "₹ ••••": how the Manager reads employee amounts (04 §E.5). */
export const maskAmounts = (text: string): string => text.replace(/₹[\d,]+(\.\d+)?/g, '₹ ••••');
