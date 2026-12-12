import { Icon, type IconName } from '@vp/ui-tokens/icons';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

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

/** `/reports` (03 C.12): the three v1 reports. The "next build" cards are not shown. */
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
      </div>
    </div>
  );
}
