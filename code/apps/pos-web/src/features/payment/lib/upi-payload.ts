/**
 * The UPI QR payload (05 §C.6.4, [Open] OD-15): `upi://pay?pa=…&pn=…&am=…&cu=INR`, each value
 * percent-encoded; `am` is the preview total with 2 decimals. No `tn`: the bill number is only
 * allocated at commit ([Confirmed] B4).
 */
export function upiPayload({
  upiId,
  shopName,
  totalPaise,
}: {
  upiId: string;
  shopName: string;
  totalPaise: number;
}): string {
  const paise = totalPaise % 100;
  const amount = `${String((totalPaise - paise) / 100)}.${String(paise).padStart(2, '0')}`;
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(shopName)}&am=${encodeURIComponent(amount)}&cu=INR`;
}
