/**
 * The pure key resolver (05 §B.11.1): one global listener reads a snapshot of the stores and asks
 * this function what a key means. First matching context wins, in the priority order of B.11.2.
 * Rows for billing, weight, payment and history arrive with their milestones.
 */
export interface KeyInput {
  key: string;
  repeat: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export interface KeySnapshot {
  blocking: boolean;
  screen: 'booting' | 'pairing' | 'signIn' | 'billing';
  popoverOpen: boolean;
  /** `document.activeElement` is an input or textarea. */
  typing: boolean;
}

export type KeyAction =
  | { type: 'swallow' }
  | { type: 'connectivityRetry' }
  | { type: 'pair' }
  | { type: 'pinDigit'; digit: string }
  | { type: 'pinBackspace' }
  | { type: 'signIn' }
  | { type: 'closePopover' };

export type KeyActionType = KeyAction['type'];

const isDigit = (k: string): boolean => k.length === 1 && k >= '0' && k <= '9';

export function resolveKey(e: KeyInput, s: KeySnapshot): KeyAction | null {
  // 0 — the blocking connectivity overlay accepts only Enter (C.12).
  if (s.blocking) {
    if (e.key === 'Enter' && !e.repeat) return { type: 'connectivityRetry' };
    return { type: 'swallow' };
  }
  // A held Enter never submits twice ([Decision] B.11.1).
  if (e.key === 'Enter' && e.repeat) return null;
  // 1 — pairing: Enter pairs; the code input keeps every other key.
  if (s.screen === 'pairing') return e.key === 'Enter' ? { type: 'pair' } : null;
  // 4 — sign-in: digits and Backspace edit the PIN, Enter signs in.
  if (s.screen === 'signIn') {
    if (e.ctrlKey || e.altKey || e.metaKey) return null;
    if (isDigit(e.key)) return { type: 'pinDigit', digit: e.key };
    if (e.key === 'Backspace') return { type: 'pinBackspace' };
    if (e.key === 'Enter') return { type: 'signIn' };
    return null;
  }
  // Popovers close on Esc before anything below sees it ([Decision] B.11.2).
  if (s.screen === 'billing' && s.popoverOpen && e.key === 'Escape')
    return { type: 'closePopover' };
  return null;
}
