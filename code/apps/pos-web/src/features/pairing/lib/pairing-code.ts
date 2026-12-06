/**
 * The pairing code as typed (05 §B.10, 06 §C.1): upper-cased, spaces and hyphens removed, at most
 * 8 significant characters, shown as `XXXX-XXXX`. The contract's `PairingCode` checks the alphabet.
 */
export function normalisePairingCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, '').slice(0, 8);
}

export function displayPairingCode(code: string): string {
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}
