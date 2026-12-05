import { type ReactElement, type ReactNode, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useOverlay } from '../overlay';
import styles from './Modal.module.css';

interface ModalProps {
  title: ReactNode;
  width: 420 | 480 | 520 | 560 | 600 | 680;
  onClose: () => void;
  /** `alertdialog` for messages that must be acknowledged (PIN once, 03 C.18.3). */
  role?: 'dialog' | 'alertdialog';
  /** False: Esc and the scrim do nothing; only the dialog's own button closes it. */
  dismissable?: boolean;
  children: ReactNode;
}

/**
 * Centred dialog (03 B.14): `role="dialog"` `aria-modal`, labelled by its title; Esc and a scrim
 * click close it; focus, `inert` and keys via `useOverlay`.
 */
export function Modal({
  title,
  width,
  onClose,
  role = 'dialog',
  dismissable = true,
  children,
}: ModalProps): ReactElement {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const dismiss = () => {
    if (dismissable) onClose();
  };
  useOverlay(layerRef, dialogRef, dismiss);
  const closeRef = useRef(dismiss);
  useEffect(() => {
    closeRef.current = dismiss;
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
      {/* Pointer-only: keyboard users close with Esc (useOverlay). */}
      <div ref={scrimRef} className={styles.scrim} data-testid="modal-scrim" />
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.dialog}
        style={{ width }}
      >
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
