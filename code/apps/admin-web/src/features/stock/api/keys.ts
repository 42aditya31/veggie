/** Stock keys (03 B.8.2): overview, today's wastage by business date, mismatches. */
export const stockKeys = {
  all: ['stock'] as const,
  overview: () => [...stockKeys.all, 'overview'] as const,
  wastage: (date: string) => [...stockKeys.all, 'wastage', date] as const,
  mismatches: () => [...stockKeys.all, 'mismatches'] as const,
};
