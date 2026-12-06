import { useEffect, useState } from 'react';

import { MonogramTile } from '@/shared/ui/MonogramTile';
import { Spinner } from '@/shared/ui/Spinner';

import styles from './BootScreen.module.css';

/** The booting screen (05 §B.4.4): the monogram alone, a spinner only after 400 ms. */
export function BootScreen() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setSlow(true);
    }, 400);
    return () => {
      clearTimeout(t);
    };
  }, []);
  return (
    <div className={styles.screen}>
      <MonogramTile size={64} />
      <span className={styles.spin}>{slow && <Spinner size={24} label="Loading" />}</span>
    </div>
  );
}
