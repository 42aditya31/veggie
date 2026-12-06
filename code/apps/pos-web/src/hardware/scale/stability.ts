/** Readings within this of the newest count as the same weight: 0.002 kg ([Confirmed] "< 2 g"). */
const TOLERANCE_MILLI = 2;
const WINDOW = 3;

/**
 * Steadiness (05 §D.2): the scale's ST token, or 3 readings within 2 g of the newest.
 * `reset()` is "Weigh again": the next 3 readings must qualify again.
 */
export function createStability() {
  let window: number[] = [];
  return {
    push(grossMilli: number, hasStToken: boolean): boolean {
      window = [...window, grossMilli].slice(-WINDOW);
      return (
        hasStToken ||
        (window.length === WINDOW &&
          window.every((v) => Math.abs(v - grossMilli) < TOLERANCE_MILLI))
      );
    },
    reset(): void {
      window = [];
    },
  };
}
