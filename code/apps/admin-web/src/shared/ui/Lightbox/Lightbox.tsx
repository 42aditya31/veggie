import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useOverlay } from '../overlay';
import styles from './Lightbox.module.css';

/** Full-screen photo viewer (03 C.14): "Close" ✕; Esc or a click on the backdrop closes it. */
export function Lightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}): ReactElement {
  const layerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useOverlay(layerRef, dialogRef, onClose);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const backdrop = backdropRef.current;
    const close = () => {
      closeRef.current();
    };
    backdrop?.addEventListener('click', close);
    return () => {
      backdrop?.removeEventListener('click', close);
    };
  }, []);

  return createPortal(
    <div ref={layerRef} className={styles.layer}>
      <div ref={backdropRef} className={styles.backdrop} data-testid="lightbox-backdrop" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={alt}
        tabIndex={-1}
        className={styles.dialog}
      >
        <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
        <img src={src} alt={alt} className={styles.image} />
      </div>
    </div>,
    document.body,
  );
}
