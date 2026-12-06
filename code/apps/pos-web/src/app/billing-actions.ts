import type { CatalogProduct } from '@vp/pos-contracts';

import { selectTotals, useCartStore } from '@/features/cart';
import { blurSearch, useCatalogView, visibleProducts } from '@/features/catalog';
import { usePaymentStore } from '@/features/payment';
import { playSound, useUiStore } from '@/features/shell';
import { scaleAdapter, scaleReady, useScaleStore } from '@/hardware/scale';

const WEIGHED = new Set(['kg', 'g']);

/**
 * Tap a tile (05 §C.3.5): counted → +1 on its line; weighed → the weight modal, "From scale" when
 * the scale is ready, else "Type weight" in grams for g products, kg otherwise ([Confirmed] L341).
 */
export function tapProduct(p: CatalogProduct): void {
  if (p.out) return;
  if (WEIGHED.has(p.unit)) {
    const fromScale = scaleReady(useScaleStore.getState());
    useUiStore
      .getState()
      .openWeight(p.id, fromScale ? 'scale' : 'manual', p.unit === 'g' ? 'g' : 'kg');
    if (fromScale) {
      useScaleStore.getState().markUnstable();
      scaleAdapter().markUnstable();
    }
    return;
  }
  useCartStore.getState().addCounted(p);
  playSound('tick');
}

/**
 * New bill (05 §C.7): lines, selection and customer, the search, the payment draft and the tare
 * (PF-OQ-5) all go; the sale complete overlay closes.
 */
export function newBill(): void {
  useCartStore.getState().resetForNewBill();
  useCatalogView.getState().setSearch('');
  usePaymentStore.getState().reset();
  useScaleStore.getState().clearTare();
  useUiStore.getState().closePanel();
}

/** Pay / F12 (05 §C.3.6): the mobile first, a ₹0 preview refused before the server sees it. */
export function pay(): void {
  const cart = useCartStore.getState();
  if (cart.lines.length === 0) return;
  const ui = useUiStore.getState();
  if (selectTotals(cart).totalPaise === 0) {
    ui.toast('Bill total is ₹0. Add an item or remove this one.');
    return;
  }
  if (cart.customer === null) ui.openCustomer('pay');
  else ui.openPayment();
}

/** F4 / customer button: the modal in `bill` mode, prefilled ([Confirmed] L565). */
export function openCustomerForBill(): void {
  const { customer } = useCartStore.getState();
  useUiStore
    .getState()
    .openCustomer(
      'bill',
      customer === null ? undefined : { digits: customer.mobile, name: customer.name ?? '' },
    );
}

/** Esc on billing: clear a search, else clear the lines; the customer stays ([Confirmed] L446). */
export function billingEscape(): void {
  const view = useCatalogView.getState();
  if (view.search !== '') view.setSearch('');
  else useCartStore.getState().clearLines();
}

/** Enter in the search box: add only the first result and blur, so a scanner cannot add twice. */
export function searchEnter(index: Parameters<typeof visibleProducts>[0] | undefined): void {
  if (index === undefined) return;
  const { tab, search } = useCatalogView.getState();
  const first = visibleProducts(index, { tab, search })[0];
  if (first === undefined) return;
  tapProduct(first);
  blurSearch();
}
