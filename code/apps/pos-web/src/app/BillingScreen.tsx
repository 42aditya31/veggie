import { CartPanel, useCartStore } from '@/features/cart';
import { CashierMenu } from '@/features/cashier-menu';
import { CategoryTabs, focusSearch, ProductGrid, SearchBox, useCatalog } from '@/features/catalog';
import { CustomerMobileModal } from '@/features/customer';
import { TopBar, useKeyAction } from '@/features/shell';
import { WeightEntryModal } from '@/features/weight-entry';

import {
  billingEscape,
  openCustomerForBill,
  pay,
  searchEnter,
  tapProduct,
} from './billing-actions';
import styles from './BillingScreen.module.css';

/** The billing screen (05 §C.3): top bar, product panel and bill panel, with their modals. */
export function BillingScreen() {
  const index = useCatalog().data?.index;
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
      <TopBar search={<SearchBox />} />
      <main className={styles.body} aria-label="Billing">
        <section className={styles.products} aria-label="Products">
          <CategoryTabs />
          <ProductGrid onTap={tapProduct} />
        </section>
        <CartPanel onPay={pay} />
      </main>
      <CashierMenu />
      <WeightEntryModal />
      <CustomerMobileModal />
    </div>
  );
}
