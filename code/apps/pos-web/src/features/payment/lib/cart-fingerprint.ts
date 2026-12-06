/**
 * A stable string for "the same cart" (05 §B.7.5): mobile, lines and mode. Kept only to match an
 * unresolved sale to the cart that sent it.
 */
export function cartFingerprint(
  mobile: string,
  lines: readonly {
    productId: number;
    qtyMilli: number;
    unitPricePaise: number;
    entryMode: string;
  }[],
  mode: string,
): string {
  const body = lines
    .map(
      (l) =>
        `${String(l.productId)}:${String(l.qtyMilli)}:${String(l.unitPricePaise)}:${l.entryMode}`,
    )
    .join(',');
  return `${mobile}|${mode}|${body}`;
}
