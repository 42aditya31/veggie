/**
 * One `txn` per payment-panel opening, reused on every retry (05 §B.5.3, 06 §C.7):
 * `{terminal}-{base36 ms}-{4 base36 chars}`, matching `^POS-\d{2}-[0-9a-z]{6,12}-[0-9a-z]{4}$`.
 */
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

const randomIndexes = (): number[] =>
  [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b % 36);

export function newTxn(
  terminalCode: string,
  now: () => number = Date.now,
  random: () => number[] = randomIndexes,
): string {
  const tail = random()
    .map((i) => ALPHABET.charAt(i))
    .join('');
  return `${terminalCode}-${now().toString(36)}-${tail}`;
}
