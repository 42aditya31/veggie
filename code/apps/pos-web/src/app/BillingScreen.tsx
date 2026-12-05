import { CashierMenu } from '@/features/cashier-menu';
import { TopBar } from '@/features/shell';

import styles from './BillingScreen.module.css';

/** The billing screen frame (05 §C.3): top bar over the body. The body arrives in M2. */
export function BillingScreen() {
  return (
    <div className={styles.screen}>
      <TopBar />
      <main className={styles.body} aria-label="Billing" />
      <CashierMenu />
    </div>
  );
}
