import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement } from 'react';

import { Button } from '@/shared/ui';

import styles from './Prices.module.css';

const STEPS = ["Type today's cost", 'Your margin is added', 'New price goes live on the POS'];

/** Header card (03 C.6): heading, three steps, today's progress, "Edit margins". */
export function PricesHeader({
  summary,
  onEditMargins,
}: {
  summary: { updatedToday: number; total: number } | undefined;
  onEditMargins: () => void;
}): ReactElement {
  const pct = summary && summary.total > 0 ? (100 * summary.updatedToday) / summary.total : 0;
  return (
    <section className={styles.header}>
      <div className={styles.headerMain}>
        <h2 className={styles.heading}>Enter today&apos;s cost. Prices update themselves.</h2>
        <ol className={styles.steps}>
          {STEPS.map((step, index) => (
            <li key={step} className={styles.step}>
              <span className={styles.stepNo} aria-hidden="true">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        {summary ? (
          <div className={styles.progress}>
            <span className={styles.progressTrack} aria-hidden="true">
              <span className={styles.progressFill} style={{ width: `${String(pct)}%` }} />
            </span>
            <span className="tnum">
              {summary.updatedToday} of {summary.total} products updated today
            </span>
          </div>
        ) : null}
      </div>
      <Button variant="secondary" onClick={onEditMargins}>
        <Icon name="percent" />
        Edit margins
      </Button>
    </section>
  );
}
