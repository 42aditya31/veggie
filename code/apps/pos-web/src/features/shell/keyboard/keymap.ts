/**
 * The pure key resolver (05 §B.11.1): one global listener reads a snapshot of the stores and asks
 * this function what a key means. First matching context wins, in the priority order of B.11.2.
 * Bill history (5–7) arrives with M4.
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
  /** The focused input is the product search box. */
  searchFocused: boolean;
  modal: 'none' | 'weightEntry' | 'customerMobile';
  weightSource: 'scale' | 'manual' | null;
  panel: 'none' | 'payment' | 'saleComplete';
  history: 'closed' | 'view' | 'edit';
  /** The approval PIN block is showing in edit mode. */
  pinBlock: boolean;
}

export type KeyAction =
  | { type: 'swallow' }
  | { type: 'connectivityRetry' }
  | { type: 'pair' }
  | { type: 'pinDigit'; digit: string }
  | { type: 'pinBackspace' }
  | { type: 'signIn' }
  | { type: 'closePopover' }
  | { type: 'customerClose' }
  | { type: 'customerSave' }
  | { type: 'customerDigit'; digit: string }
  | { type: 'customerBackspace' }
  | { type: 'weightKey'; key: string }
  | { type: 'weightBackspace' }
  | { type: 'weightAdd' }
  | { type: 'weightClose' }
  | { type: 'weightTare' }
  | { type: 'weightReweigh' }
  | { type: 'paymentBack' }
  | { type: 'paymentComplete' }
  | { type: 'paymentMode'; mode: 'cash' | 'upi' | 'split' }
  | { type: 'paymentDigit'; digit: string }
  | { type: 'paymentBackspace' }
  | { type: 'newBill' }
  | { type: 'historyOpen' }
  | { type: 'historyClose' }
  | { type: 'historyEdit' }
  | { type: 'editCancel' }
  | { type: 'editSave' }
  | { type: 'editPinDigit'; digit: string }
  | { type: 'editPinBackspace' }
  | { type: 'focusSearch' }
  | { type: 'openCustomer' }
  | { type: 'toast'; text: string }
  | { type: 'pay' }
  | { type: 'billingEscape' }
  | { type: 'removeSelected' }
  | { type: 'searchEnter' };

export type KeyActionType = KeyAction['type'];

const isDigit = (k: string): boolean => k.length === 1 && k >= '0' && k <= '9';
const isFKey = (k: string): boolean => /^F\d{1,2}$/.test(k);
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

export function resolveKey(e: KeyInput, s: KeySnapshot): KeyAction | null {
  // 0 — the blocking connectivity overlay accepts only Enter (C.12).
  if (s.blocking) {
    if (e.key === 'Enter' && !e.repeat) return { type: 'connectivityRetry' };
    return { type: 'swallow' };
  }
  // A held Enter, F-key or Delete never acts twice ([Decision] B.11.1).
  if (e.repeat && (e.key === 'Enter' || e.key === 'Delete' || isFKey(e.key) || e.altKey))
    return null;
  // 1 — pairing: Enter pairs; the code input keeps every other key.
  if (s.screen === 'pairing') return e.key === 'Enter' ? { type: 'pair' } : null;
  // 2 — customer modal (it can sit over the payment panel, I3).
  if (s.screen === 'billing' && s.modal === 'customerMobile') {
    if (e.key === 'Escape') return { type: 'customerClose' };
    if (e.key === 'Enter') return { type: 'customerSave' };
    // Digits and Backspace belong to the name field while it has focus ([Confirmed] L406–413).
    if (s.typing) return null;
    if (isDigit(e.key)) return { type: 'customerDigit', digit: e.key };
    if (e.key === 'Backspace') return { type: 'customerBackspace' };
    return null;
  }
  // 3 — sale complete: any key except a modifier is New bill ([Confirmed] L414).
  if (s.screen === 'billing' && s.panel === 'saleComplete') {
    return MODIFIERS.has(e.key) ? null : { type: 'newBill' };
  }
  // 4 — sign-in: digits and Backspace edit the PIN, Enter signs in.
  if (s.screen === 'signIn') {
    if (e.ctrlKey || e.altKey || e.metaKey) return null;
    if (isDigit(e.key)) return { type: 'pinDigit', digit: e.key };
    if (e.key === 'Backspace') return { type: 'pinBackspace' };
    if (e.key === 'Enter') return { type: 'signIn' };
    return null;
  }
  if (s.screen !== 'billing') return null;
  // 5 — Bill history, editing: digits are the approval PIN only while its block shows.
  if (s.history === 'edit') {
    if (e.key === 'Escape') return { type: 'editCancel' };
    if (e.key === 'Enter') return { type: 'editSave' };
    if (s.pinBlock && isDigit(e.key)) return { type: 'editPinDigit', digit: e.key };
    if (s.pinBlock && e.key === 'Backspace') return { type: 'editPinBackspace' };
    return null;
  }
  // 6 — Bill history, viewing; nothing falls through to the panels below it.
  if (s.history === 'view') {
    if (e.key === 'Escape' || e.key === 'F6') return { type: 'historyClose' };
    if ((e.key === 'e' || e.key === 'E') && !s.typing) return { type: 'historyEdit' };
    return null;
  }
  // 7 — F6 opens Bill history, closing the weight modal first (PF-OQ-11), also over payment.
  if (e.key === 'F6') return { type: 'historyOpen' };
  // 8 — weight modal.
  if (s.modal === 'weightEntry') {
    const k = e.key;
    if (s.weightSource === 'scale' && (k === 't' || k === 'T')) return { type: 'weightTare' };
    if (s.weightSource === 'scale' && (k === 'r' || k === 'R')) return { type: 'weightReweigh' };
    if (isDigit(k) || k === '.') return { type: 'weightKey', key: k };
    if (k === 'Backspace') return { type: 'weightBackspace' };
    if (k === 'Enter') return { type: 'weightAdd' };
    if (k === 'Escape') return { type: 'weightClose' };
    return null;
  }
  // 9 — payment panel (its handlers ignore Esc and Enter while submitting).
  if (s.panel === 'payment') {
    if (e.key === 'Escape') return { type: 'paymentBack' };
    if (e.key === 'Enter') return { type: 'paymentComplete' };
    if (e.altKey && (e.key === '1' || e.key === '2' || e.key === '3')) {
      return {
        type: 'paymentMode',
        mode: e.key === '1' ? 'cash' : e.key === '2' ? 'upi' : 'split',
      };
    }
    if (isDigit(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey)
      return { type: 'paymentDigit', digit: e.key };
    if (e.key === 'Backspace') return { type: 'paymentBackspace' };
    return null;
  }
  // Popovers close on Esc before the billing row sees it ([Decision] B.11.2).
  if (s.popoverOpen && e.key === 'Escape') return { type: 'closePopover' };
  if (s.panel !== 'none') return null;
  // 10 — billing screen.
  switch (e.key) {
    case 'F2':
      return { type: 'focusSearch' };
    case 'F4':
      return { type: 'openCustomer' };
    case 'F8':
      return { type: 'toast', text: 'Hold bill: next build' };
    case 'F9':
      return { type: 'toast', text: 'Discount: next build' };
    case 'F12':
      return { type: 'pay' };
    case 'Escape':
      return { type: 'billingEscape' };
    case 'Delete':
      // While typing, Delete keeps its text meaning ([Decision] fixes B10).
      return s.typing ? null : { type: 'removeSelected' };
    case 'Enter':
      return s.searchFocused ? { type: 'searchEnter' } : null;
    default:
      return null;
  }
}
