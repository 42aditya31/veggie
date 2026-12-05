import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ReactElement, type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useOverlay } from '../overlay';
import styles from './Drawer.module.css';

interface DrawerProps {
  title: ReactNode;
  sub?: ReactNode;
  /** The header tile's icon; `leading` replaces the tile (e.g. an Avatar). */
  icon?: IconName;
  leading?: ReactNode;
  /** Header buttons before the close X (e.g. "Edit"). */
  actions?: ReactNode;
  /** 560 customer · 640 employee · 720 product · 860 margins (03 B.14). */
  width: 560 | 640 | 720 | 860;
  onClose: () => void;
  /** Extra header rows under the title (e.g. the margins drawer's category chips). */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Right-side drawer (03 B.14): header / scrolling body / footer over a scrim; `role="dialog"`
 * `aria-modal` labelled by its title; Esc, scrim and the X close it; focus and `inert` via
 * `useOverlay`.
 */
export function Drawer({
  title,
  sub,
  icon = 'leaf',
  leading,
  actions,
  width,
  onClose,
  header,
  footer,
  children,
}: DrawerProps): ReactElement {
  const titleId = useId();
  const layerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  useOverlay(layerRef, dialogRef, onClose);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const scrim = scrimRef.current;
    const onScrimClick = () => {
      closeRef.current();
    };
    scrim?.addEventListener('click', onScrimClick);
    return () => {
      scrim?.removeEventListener('click', onScrimClick);
    };
  }, []);

  return createPortal(
    <div ref={layerRef} className={styles.layer}>
      {/* Pointer-only: keyboard users close with Esc (useOverlay) or the X. */}
      <div ref={scrimRef} className={styles.scrim} data-testid="drawer-scrim" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.drawer}
        style={{ width }}
      >
        <div className={styles.head}>
          <div className={styles.titleRow}>
            {leading ?? (
              <span className={styles.icon} aria-hidden="true">
                <Icon name={icon} />
              </span>
            )}
            <span className={styles.titles}>
              <h2 id={titleId} className={styles.title}>
                {title}
              </h2>
              {sub === undefined ? null : <span className={styles.sub}>{sub}</span>}
            </span>
            {actions}
            <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
              <Icon name="x" />
            </button>
          </div>
          {header}
        </div>
        <div className={`${styles.body} vp-thin`}>{children}</div>
        {footer === undefined ? null : <div className={styles.foot}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
