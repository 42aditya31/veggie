/**
 * POS-side display helpers that are not business maths (money and quantities are in @vp/domain).
 * Times use Asia/Kolkata with the en-US pattern, because en-IN prints "pm" (05 §C.0).
 */
const TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});

/** "7:42 PM". */
export function formatTime(at: string | Date): string {
  return TIME.format(typeof at === 'string' ? new Date(at) : at);
}

/** Avatar letters: the first letter of the first two words, as the design does (POS v3 L458). */
export function initials(name: string): string {
  return name
    .split(' ')
    .filter((w) => w !== '')
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2);
}
