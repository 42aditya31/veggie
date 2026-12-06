import type { EDIT_REASONS } from '@vp/pos-contracts';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';

/** Screen and overlay state machine (05 §B.4.2). Layers stack in the design's z-order (B.4.1). */
export type Screen =
  | { kind: 'booting' }
  | { kind: 'pairing'; notice: string | null }
  | { kind: 'signIn'; notice: string | null }
  | { kind: 'billing' };

export type PrintStatus = 'printing' | 'printed' | 'failed';
export type Panel =
  | { kind: 'none' }
  | { kind: 'payment' }
  | {
      kind: 'saleComplete';
      billNo: string;
      changePaise: number;
      print: PrintStatus;
      held: boolean;
    };

export type BillScope = 'mine' | 'counter' | 'all';
export type EditReason = (typeof EDIT_REASONS)[number];
export interface EditDraft {
  billNo: string;
  expectRev: number;
  qtyByLine: Readonly<Record<number, number>>;
  settlementMode: 'cash' | 'upi' | null;
  reason: EditReason;
  /** 0–4 digits; never persisted, never logged. */
  pin: string;
  pinMessage: { text: string; tone: 'error' | 'neutral' } | null;
  /** Bumped to replay the PIN block shake. */
  pinShake: number;
  approval: { reasonText: string; approverNames: readonly string[] } | null;
  idempotencyKey: string | null;
  saving: boolean;
}
export type History =
  | { kind: 'closed' }
  | { kind: 'view'; scope: BillScope; q: string; selected: string | null }
  | { kind: 'edit'; scope: BillScope; q: string; selected: string; draft: EditDraft };

export type WeightMode = 'kg' | 'g' | 'amt';
export type Modal =
  | { kind: 'none' }
  | {
      kind: 'weightEntry';
      productId: number;
      source: 'scale' | 'manual';
      mode: WeightMode;
      entry: string;
      shake: number;
    }
  | {
      kind: 'customerMobile';
      mode: 'bill' | 'pay';
      digits: string;
      name: string;
      error: string | null;
      shake: number;
    };

export type PopoverKind = 'cashierMenu' | 'devices';
export type Popover = { kind: 'none' } | { kind: PopoverKind };
export type Blocking = { kind: 'none' } | { kind: 'connectivity'; since: number; probing: boolean };

export interface UiState {
  screen: Screen;
  panel: Panel;
  history: History;
  modal: Modal;
  popover: Popover;
  blocking: Blocking;
  toastMessage: { id: number; text: string } | null;
  updateAvailable: boolean;
  updateRequired: boolean;
}

export interface UiActions {
  toPairing(notice: string | null): void;
  toSignIn(notice: string | null): void;
  toBilling(): void;
  togglePopover(kind: PopoverKind): void;
  closePopover(): void;
  /** I6: freezes input, keeps every layer and store. */
  showConnectivity(now: number): void;
  hideConnectivity(): void;
  setProbing(probing: boolean): void;
  /** Replaces any current toast; clears after 2600 ms (05 §C.11). */
  toast(text: string): void;
  setUpdateAvailable(): void;
  setUpdateRequired(): void;
  openWeight(productId: number, source: 'scale' | 'manual', mode: WeightMode): void;
  openCustomer(mode: 'bill' | 'pay', prefill?: { digits: string; name: string }): void;
  /** Only the fields of the open modal are applied. */
  patchModal(patch: ModalPatch): void;
  shakeModal(): void;
  closeModal(): void;
  openPayment(): void;
  closePanel(): void;
  /** I5: replaces the payment panel and closes any modal. */
  showSaleComplete(billNo: string, changePaise: number): void;
  /** A failed print holds the overlay so the cashier sees NOT PRINTED (05 §C.7). */
  setPrintStatus(status: PrintStatus): void;
  holdSaleComplete(): void;
  /** Last scope and search, first bill selected by the list (05 §C.8.1); closes the weight modal (I2) and popovers (I4). */
  openHistory(): void;
  /** Discards any unsaved edit ([Confirmed] L469). */
  closeHistory(): void;
  setScope(scope: BillScope): void;
  setQuery(q: string): void;
  selectBill(billNo: string | null): void;
  startEdit(bill: { billNo: string; rev: number }): void;
  cancelEdit(): void;
  patchDraft(patch: Partial<EditDraft>): void;
  /** After a save or a conflict: back to viewing the same bill. */
  finishEdit(): void;
}

export interface ModalPatch {
  source?: 'scale' | 'manual';
  mode?: WeightMode;
  entry?: string;
  digits?: string;
  name?: string;
  error?: string | null;
}

export const TOAST_MS = 2600;

const CLOSED_LAYERS = {
  panel: { kind: 'none' },
  history: { kind: 'closed' },
  modal: { kind: 'none' },
  popover: { kind: 'none' },
} as const satisfies Pick<UiState, 'panel' | 'history' | 'modal' | 'popover'>;

const INITIAL: UiState = {
  screen: { kind: 'booting' },
  ...CLOSED_LAYERS,
  blocking: { kind: 'none' },
  toastMessage: null,
  updateAvailable: false,
  updateRequired: false,
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Scope and search survive closing Bill history within the session (05 §C.8.1). */
let historyMemory: { scope: BillScope; q: string } = { scope: 'mine', q: '' };
let toastSeq = 0;

export const useUiStore = create<UiState & UiActions>()(
  subscribeWithSelector((set, get) => ({
    ...INITIAL,
    // I1: any screen other than billing closes every layer above it.
    toPairing: (notice) => {
      set({ screen: { kind: 'pairing', notice }, ...CLOSED_LAYERS });
    },
    toSignIn: (notice) => {
      set({ screen: { kind: 'signIn', notice }, ...CLOSED_LAYERS });
    },
    toBilling: () => {
      set({ screen: { kind: 'billing' }, ...CLOSED_LAYERS });
    },
    // I4: one popover at a time.
    togglePopover: (kind) => {
      set({ popover: get().popover.kind === kind ? { kind: 'none' } : { kind } });
    },
    closePopover: () => {
      set({ popover: { kind: 'none' } });
    },
    showConnectivity: (now) => {
      if (get().blocking.kind === 'connectivity') return;
      set({ blocking: { kind: 'connectivity', since: now, probing: false } });
    },
    hideConnectivity: () => {
      set({ blocking: { kind: 'none' } });
    },
    setProbing: (probing) => {
      const { blocking } = get();
      if (blocking.kind === 'connectivity') set({ blocking: { ...blocking, probing } });
    },
    toast: (text) => {
      toastSeq += 1;
      const id = toastSeq;
      set({ toastMessage: { id, text } });
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (get().toastMessage?.id === id) set({ toastMessage: null });
      }, TOAST_MS);
    },
    setUpdateAvailable: () => {
      set({ updateAvailable: true });
    },
    setUpdateRequired: () => {
      set({ updateRequired: true });
    },
    openWeight: (productId, source, mode) => {
      set({
        modal: { kind: 'weightEntry', productId, source, mode, entry: '', shake: 0 },
        popover: { kind: 'none' },
      });
    },
    openCustomer: (mode, prefill) => {
      set({
        modal: {
          kind: 'customerMobile',
          mode,
          digits: prefill?.digits ?? '',
          name: prefill?.name ?? '',
          error: null,
          shake: 0,
        },
        popover: { kind: 'none' },
      });
    },
    patchModal: (p) => {
      const m = get().modal;
      if (m.kind === 'weightEntry') {
        set({
          modal: {
            ...m,
            source: p.source ?? m.source,
            mode: p.mode ?? m.mode,
            entry: p.entry ?? m.entry,
          },
        });
      } else if (m.kind === 'customerMobile') {
        set({
          modal: {
            ...m,
            digits: p.digits ?? m.digits,
            name: p.name ?? m.name,
            error: p.error === undefined ? m.error : p.error,
          },
        });
      }
    },
    shakeModal: () => {
      const m = get().modal;
      if (m.kind !== 'none') set({ modal: { ...m, shake: m.shake + 1 } });
    },
    closeModal: () => {
      set({ modal: { kind: 'none' } });
    },
    openPayment: () => {
      set({ panel: { kind: 'payment' }, popover: { kind: 'none' } });
    },
    closePanel: () => {
      set({ panel: { kind: 'none' } });
    },
    showSaleComplete: (billNo, changePaise) => {
      set({
        panel: { kind: 'saleComplete', billNo, changePaise, print: 'printing', held: false },
        modal: { kind: 'none' },
        popover: { kind: 'none' },
      });
    },
    setPrintStatus: (print) => {
      const p = get().panel;
      if (p.kind === 'saleComplete')
        set({ panel: { ...p, print, held: p.held || print === 'failed' } });
    },
    openHistory: () => {
      set({
        history: { kind: 'view', scope: historyMemory.scope, q: historyMemory.q, selected: null },
        popover: { kind: 'none' },
        modal: get().modal.kind === 'weightEntry' ? { kind: 'none' } : get().modal,
      });
    },
    closeHistory: () => {
      const h = get().history;
      if (h.kind !== 'closed') historyMemory = { scope: h.scope, q: h.q };
      set({ history: { kind: 'closed' } });
    },
    // I7: while editing, scope, search and selection do not change.
    setScope: (scope) => {
      const h = get().history;
      if (h.kind === 'view') set({ history: { ...h, scope, selected: null } });
    },
    setQuery: (q) => {
      const h = get().history;
      if (h.kind === 'view') set({ history: { ...h, q } });
    },
    selectBill: (selected) => {
      const h = get().history;
      if (h.kind === 'view') set({ history: { ...h, selected } });
    },
    startEdit: ({ billNo, rev }) => {
      const h = get().history;
      if (h.kind !== 'view') return;
      set({
        history: {
          kind: 'edit',
          scope: h.scope,
          q: h.q,
          selected: billNo,
          draft: {
            billNo,
            expectRev: rev,
            qtyByLine: {},
            settlementMode: null,
            reason: 'customer_changed_mind',
            pin: '',
            pinMessage: null,
            pinShake: 0,
            approval: null,
            idempotencyKey: null,
            saving: false,
          },
        },
      });
    },
    cancelEdit: () => {
      const h = get().history;
      if (h.kind === 'edit')
        set({ history: { kind: 'view', scope: h.scope, q: h.q, selected: h.selected } });
    },
    patchDraft: (patch) => {
      const h = get().history;
      if (h.kind === 'edit') set({ history: { ...h, draft: { ...h.draft, ...patch } } });
    },
    finishEdit: () => {
      get().cancelEdit();
    },
    holdSaleComplete: () => {
      const p = get().panel;
      if (p.kind === 'saleComplete') set({ panel: { ...p, held: true } });
    },
  })),
);

/** Tests only: back to the boot state. */
export function resetUiStore(): void {
  clearTimeout(toastTimer);
  historyMemory = { scope: 'mine', q: '' };
  useUiStore.setState(INITIAL);
}
