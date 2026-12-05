import type { ReactNode } from 'react';

import { CANVAS_H, CANVAS_W, useFitScale } from '../hooks/use-fit-scale';
import styles from './Canvas.module.css';

/** The designed 1366 × 768 canvas, scaled down to the window and centred (05 §B.12). */
export function Canvas({ children }: { children: ReactNode }) {
  const scale = useFitScale();
  return (
    <div className={styles.backdrop}>
      <div className={styles.frame} style={{ width: CANVAS_W * scale, height: CANVAS_H * scale }}>
        <div className={styles.canvas} style={{ transform: `scale(${String(scale)})` }}>
          {children}
        </div>
      </div>
    </div>
  );
}
