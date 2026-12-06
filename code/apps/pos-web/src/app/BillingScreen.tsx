import { Suspense, useEffect } from 'react';

import { BillHistoryOverlay } from '@/features/bill-history';
import { CartPanel, useCartStore } from '@/features/cart';
import { CashierMenu } from '@/features/cashier-menu';
import { CategoryTabs, focusSearch, ProductGrid, SearchBox, useCatalog } from '@/features/catalog';
import { CustomerMobileModal } from '@/features/customer';
import { DeviceChips, DevicesPopover } from '@/features/devices';
import { PaymentPanel } from '@/features/payment';
import { SaleCompleteOverlay } from '@/features/sale-complete';
import { TopBar, useKeyAction, useUiStore } from '@/features/shell';
import { WeightEntryModal } from '@/features/weight-entry';
import { prefetchPrinter } from '@/hardware/printer';

import {
  billingEscape,
  newBill,
  openCustomerForBill,
  pay,
  searchEnter,
  tapProduct,
} from './billing-actions';
import styles from './BillingScreen.module.css';

/** The billing screen (05 §C.3): top bar, product panel and bill panel, with their modals. */
export function BillingScreen() {
  const index = useCatalog().data?.index;
  // The print renderer loads right after sign-in, so the first print never waits (05 §B.13.4).
  useEffect(() => {
    prefetchPrinter();
  }, []);
  const historyOpen = useUiStore((s) => s.history.kind !== 'closed');
  const devicesOpen = useUiStore((s) => s.popover.kind === 'devices');
  useKeyAction('historyOpen', () => {
    useUiStore.getState().openHistory();
  });
  useKeyAction('focusSearch', focusSearch);
  useKeyAction('openCustomer', openCustomerForBill);
  useKeyAction('pay', pay);
  useKeyAction('billingEscape', billingEscape);
  useKeyAction('removeSelected', () => {
    useCartStore.getState().removeSelected();
  });
  useKeyAction('searchEnter', () => {
    searchEnter(index);
  });
  return (
    <div className={styles.screen}>
      <TopBar search={<SearchBox />} devices={<DeviceChips />} />
      <main className={styles.body} aria-label="Billing">
        <section className={styles.products} aria-label="Products">
          <CategoryTabs />
          <ProductGrid onTap={tapProduct} />
          <PaymentPanel />
          <SaleCompleteOverlay onNewBill={newBill} />
        </section>
        <CartPanel onPay={pay} />
      </main>
      {historyOpen && (
        <Suspense fallback={null}>
          <BillHistoryOverlay />
        </Suspense>
      )}
      <CashierMenu />
      {devicesOpen && (
        <Suspense fallback={null}>
          <DevicesPopover />
        </Suspense>
      )}
      <WeightEntryModal />
      <CustomerMobileModal />
    </div>
  );
}
