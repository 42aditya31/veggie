/** "XXXXX" and the last 5 digits: how logs and command output show a mobile number (04 §E.11). */
export const maskMobile = (mobile: string): string => `XXXXX${mobile.slice(-5)}`;
