import { create } from 'zustand';

import { appendRupeeDigit } from '../lib/cash';
import { newTxn } from '../lib/txn';

/** The payment panel's client state (05 §B.5.3). */
export type PaymentMode = 'cash' | 'upi' | 'split';
export type Submission =
  | { status: 'idle' }
  | { status: 'submitting'; attempt: 1 | 2 | 3 }
  /** `unknown` = no server answer: the sale may have committed. */
  | { status: 'failed'; message: string; outcome: 'definitive' | 'unknown' };

export interface PaymentState {
  /** Made when the panel opens; reused by every retry (05 §B.7.5). */
  txn: string | null;
  fingerprint: string | null;
  mode: PaymentMode;
  /** Digits only, ≤ 6 ([Confirmed] L438). */
  tenderedRupees: string;
  splitCashRupees: string;
  submission: Submission;
  /** The last opening whose outcome is unknown (PF-OQ-10). */
  unresolved: { txn: string; fingerprint: string } | null;
}

export interface PaymentActions {
  /** A new `txn`, or the unresolved one for the very same cart. */
  open: (terminalCode: string, fingerprint: string) => void;
  /** Refused (false) while submitting; keeps `unresolved` when the outcome is unknown. */
  close: () => boolean;
  /** Amounts are kept when switching ([Confirmed] L636). */
  setMode: (mode: PaymentMode) => void;
  /** Into the tendered amount (Cash) or the cash part (Cash + UPI); ignored on UPI. */
  typeDigit: (d: string) => void;
  backspace: () => void;
  /** Chips replace, not add. */
  setTendered: (rupees: number) => void;
  setSplitCash: (rupees: number) => void;
  submitting: (attempt: 1 | 2 | 3) => void;
  failed: (message: string, outcome: 'definitive' | 'unknown') => void;
  succeeded: () => void;
  /** Drops everything, including an unresolved txn (definitive failures, forced sign-out). */
  reset: () => void;
  clearUnresolved: () => void;
}

const AMOUNTS = { tenderedRupees: '', splitCashRupees: '' };
const INITIAL: PaymentState = {
  txn: null,
  fingerprint: null,
  mode: 'cash',
  ...AMOUNTS,
  submission: { status: 'idle' },
  unresolved: null,
};

export const usePaymentStore = create<PaymentState & PaymentActions>()((set, get) => ({
  ...INITIAL,
  open: (terminalCode, fingerprint) => {
    const { unresolved } = get();
    const txn = unresolved?.fingerprint === fingerprint ? unresolved.txn : newTxn(terminalCode);
    set({ txn, fingerprint, mode: 'cash', ...AMOUNTS, submission: { status: 'idle' } });
  },
  close: () => {
    const s = get();
    if (s.submission.status === 'submitting') return false;
    const unknown = s.submission.status === 'failed' && s.submission.outcome === 'unknown';
    set({
      txn: null,
      fingerprint: null,
      submission: { status: 'idle' },
      unresolved:
        unknown && s.txn !== null && s.fingerprint !== null
          ? { txn: s.txn, fingerprint: s.fingerprint }
          : s.unresolved,
    });
    return true;
  },
  setMode: (mode) => {
    set({ mode });
  },
  typeDigit: (d) => {
    const s = get();
    if (s.mode === 'cash') set({ tenderedRupees: appendRupeeDigit(s.tenderedRupees, d) });
    else if (s.mode === 'split') set({ splitCashRupees: appendRupeeDigit(s.splitCashRupees, d) });
  },
  backspace: () => {
    const s = get();
    if (s.mode === 'cash') set({ tenderedRupees: s.tenderedRupees.slice(0, -1) });
    else if (s.mode === 'split') set({ splitCashRupees: s.splitCashRupees.slice(0, -1) });
  },
  setTendered: (rupees) => {
    set({ tenderedRupees: String(rupees) });
  },
  setSplitCash: (rupees) => {
    set({ splitCashRupees: String(rupees) });
  },
  submitting: (attempt) => {
    set({ submission: { status: 'submitting', attempt } });
  },
  failed: (message, outcome) => {
    set({ submission: { status: 'failed', message, outcome } });
  },
  succeeded: () => {
    set({
      txn: null,
      fingerprint: null,
      ...AMOUNTS,
      submission: { status: 'idle' },
      unresolved: null,
    });
  },
  reset: () => {
    set(INITIAL);
  },
  clearUnresolved: () => {
    set({ unresolved: null });
  },
}));

/** Tests only. */
export function resetPaymentStore(): void {
  usePaymentStore.setState(INITIAL);
}
