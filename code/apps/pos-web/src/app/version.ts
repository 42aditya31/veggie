/** The running bundle's version (05 §B.14), sent as `X-VP-Client` and in every heartbeat. */
export const APP_VERSION: string = __APP_VERSION__;

/**
 * Compares dot-separated integer versions ("2026.12.5"): negative when `a` is older than `b`,
 * 0 when equal, positive when newer. A missing part counts as 0; a non-number part as 0.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const pb = b.split('.').map((p) => Number.parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
