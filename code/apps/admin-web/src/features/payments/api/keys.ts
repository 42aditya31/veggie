/** Payments and day-close keys (03 B.8.2); the SSE map refreshes `['payments']` and `['day-close']`. */
export const paymentKeys = {
  all: ['payments'] as const,
  summary: (date: string) => [...paymentKeys.all, 'summary', date] as const,
  upi: (date: string) => [...paymentKeys.all, 'upi', date] as const,
};

export const dayCloseKeys = {
  all: ['day-close'] as const,
  detail: (date: string) => [...dayCloseKeys.all, date] as const,
};
