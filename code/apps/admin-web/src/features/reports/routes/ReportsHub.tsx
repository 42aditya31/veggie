import { Icon, type IconName } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { toastBus } from '@/shared/ui';

import styles from '../components/Reports.module.css';

const LIVE: { title: string; text: string; icon: IconName; to: string }[] = [
  {
    title: 'Daily sales',
    text: 'Bills, sales and average bill by day',
    icon: 'chart',
    to: '/reports/daily-sales',
  },
  {
    title: 'Payment modes',
    text: 'Cash and UPI, day by day',
    icon: 'wallet',
    to: '/reports/payment-modes',
  },
  {
    title: 'Wastage',
    text: 'What spoiled, why, and what it cost',
    icon: 'crate',
    to: '/reports/wastage',
  },
];

/** Shown disabled: "Next build" (OD-35). */
const NEXT: { title: string; text: string; icon: IconName }[] = [
  { title: 'Product sales', text: 'Best and slowest sellers', icon: 'trendUp' },
  { title: 'Customers', text: 'New vs returning, top buyers', icon: 'users' },
  { title: 'Udhaar book', text: 'Who owes what, by age', icon: 'udhaar' },
  { title: 'GST summary', text: 'Shown when GST registered', icon: 'percent' },
  { title: 'Stock movement', text: 'Received, sold, wasted, corrected', icon: 'packet' },
];

/** `/reports` (03 C.12): the three v1 reports and the next ones, disabled. */
export default function ReportsHub(): ReactElement {
  return (
    <div className={styles.page}>
      <div className={styles.hub}>
        {LIVE.map((r) => (
          <Link key={r.title} to={r.to} className={styles.card}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Icon name={r.icon} />
            </span>
            <span className={styles.cardTitle}>{r.title}</span>
            <span className={styles.cardText}>{r.text}</span>
          </Link>
        ))}
        {NEXT.map((r) => (
          <button
            key={r.title}
            type="button"
            className={styles.cardNext}
            aria-disabled="true"
            onClick={() => {
              toastBus.show({ tone: 'info', text: `${r.title}: next build` });
            }}
          >
            <span className={styles.cardIcon} aria-hidden="true">
              <Icon name={r.icon} />
            </span>
            <span className={styles.cardTitle}>{r.title}</span>
            <span className={styles.cardText}>{r.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
