/**
 * The confirmed client checks, in the confirmed order (05 §C.2.6, POS v3 L283–286): the first
 * failing one is shown without calling the server.
 */
export function signInError(input: {
  terminal: { status: 'free' | 'in_use' | 'locked' } | null;
  cashierCode: string | null;
  pinLength: number;
}): string | null {
  if (input.terminal === null) return 'Pick a counter';
  if (input.terminal.status === 'locked') return 'This counter is locked by the owner';
  if (input.cashierCode === null) return 'Pick your name';
  if (input.pinLength < 4) return 'Enter your 4-digit PIN';
  return null;
}
