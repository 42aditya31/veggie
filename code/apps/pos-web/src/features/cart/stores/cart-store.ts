import type { CatalogProduct, EntryMode, Unit } from '@vp/pos-contracts';
import { create } from 'zustand';

import { billTotals, type BillTotals, lineAmount, WEIGHED_UNITS_SET } from './cart-math';

/** One bill line, client state until the sale is sent (05 §B.5.2). */
export interface CartLine {
  /** Local id, React key only — never sent. */
  key: string;
  productId: number;
  name: string;
  nameHi: string | null;
  unit: Unit;
  /** Captured when the line was added; later price changes never reprice it (W13, 02 §9 F5). */
  unitPricePaise: number;
  qtyMilli: number;
  entryMode: EntryMode;
}

export interface Customer {
  mobile: string;
  name: string | null;
  /** The stored real name (not the "Customer" placeholder). */
  nameKnown: boolean;
}

export interface CartState {
  lines: readonly CartLine[];
  selectedKey: string | null;
  customer: Customer | null;
}

export interface CartActions {
  /** +1 unit; merges into the product's existing line ([Confirmed] F7). */
  addCounted(p: CatalogProduct): void;
  /** Always a new line (D4). */
  addWeighed(p: CatalogProduct, qtyMilli: number, entryMode: Exclude<EntryMode, 'count'>): void;
  select(key: string): void;
  removeSelected(): void;
  remove(key: string): void;
  /** "Clear" / Esc: lines go, the customer stays ([Confirmed] L646). */
  clearLines(): void;
  setCustomer(c: Customer): void;
  /** New bill: lines, selection and customer ([Confirmed] L370). */
  resetForNewBill(): void;
  /** Sign-in: lines, selection and customer ([Decision] fixes B5/B6). */
  resetForSignIn(): void;
}

const INITIAL: CartState = { lines: [], selectedKey: null, customer: null };

const newLine = (p: CatalogProduct, qtyMilli: number, entryMode: EntryMode): CartLine => ({
  key: crypto.randomUUID(),
  productId: p.id,
  name: p.name,
  nameHi: p.nameHi,
  unit: p.unit,
  unitPricePaise: p.pricePaise,
  qtyMilli,
  entryMode,
});

export const useCartStore = create<CartState & CartActions>()((set, get) => ({
  ...INITIAL,
  addCounted: (p) => {
    const { lines } = get();
    const existing = lines.find((l) => l.productId === p.id && !WEIGHED_UNITS_SET.has(l.unit));
    if (existing === undefined) {
      const line = newLine(p, 1_000, 'count');
      set({ lines: [...lines, line], selectedKey: line.key });
      return;
    }
    set({
      lines: lines.map((l) =>
        l.key === existing.key ? { ...l, qtyMilli: l.qtyMilli + 1_000 } : l,
      ),
      selectedKey: existing.key,
    });
  },
  addWeighed: (p, qtyMilli, entryMode) => {
    const line = newLine(p, qtyMilli, entryMode);
    set({ lines: [...get().lines, line], selectedKey: line.key });
  },
  select: (key) => {
    set({ selectedKey: key });
  },
  removeSelected: () => {
    const { selectedKey } = get();
    if (selectedKey !== null) get().remove(selectedKey);
  },
  remove: (key) => {
    set({ lines: get().lines.filter((l) => l.key !== key), selectedKey: null });
  },
  clearLines: () => {
    set({ lines: [], selectedKey: null });
  },
  setCustomer: (customer) => {
    set({ customer });
  },
  resetForNewBill: () => {
    set(INITIAL);
  },
  resetForSignIn: () => {
    set(INITIAL);
  },
}));

/** Preview totals with the server's own maths (05 §B.5.2); the server's answer wins. */
export const selectTotals = (s: CartState): BillTotals =>
  billTotals(s.lines.map((l) => lineAmount(l.unitPricePaise, l.qtyMilli)));

export const selectQtyInCart = (s: CartState, productId: number): number =>
  s.lines.reduce((sum, l) => (l.productId === productId ? sum + l.qtyMilli : sum), 0);

/** Tests only. */
export function resetCartStore(): void {
  useCartStore.setState(INITIAL);
}
