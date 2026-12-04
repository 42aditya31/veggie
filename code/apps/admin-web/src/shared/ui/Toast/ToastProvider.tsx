import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type ToastInput, type ToastTone, toastBus } from './toast-bus';
import styles from './Toast.module.css';

const ICON: Record<ToastTone, IconName> = {
  success: 'checkCircle',
  info: 'info',
  alert: 'alert',
  lock: 'lock',
  error: 'xCircle',
};

interface Shown extends ToastInput {
  id: number;
}

/** Renders the single visible toast (03 C.18.1): 2.5 s, errors 6 s, paused on hover or focus. */
export function ToastProvider(): ReactElement {
  const [toast, setToast] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nextId = useRef(0);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
  }, []);

  const start = useCallback(
    (shown: Shown) => {
      stop();
      timer.current = setTimeout(
        () => {
          setToast((current) => (current?.id === shown.id ? null : current));
        },
        shown.tone === 'error' ? 6000 : 2500,
      );
    },
    [stop],
  );

  useEffect(
    () =>
      toastBus.subscribe((input) => {
        nextId.current += 1;
        const shown = { ...input, id: nextId.current };
        setToast(shown);
        start(shown);
      }),
    [start],
  );

  useEffect(() => stop, [stop]);

  const tone = toast?.tone ?? 'success';
  const resume = () => {
    if (toast) start(toast);
  };

  // On <body>, outside the app root, so an open Drawer / Modal (which makes the page inert) never
  // silences it.
  return createPortal(
    <div className={styles.region} aria-live="polite" data-overlay-keep="">
      {toast && (
        <div
          key={toast.id}
          className={styles.toast}
          role={tone === 'error' ? 'alert' : undefined}
          onMouseEnter={stop}
          onMouseLeave={resume}
          onFocus={stop}
          onBlur={resume}
        >
          <span className={styles.icon}>
            <Icon name={ICON[tone]} />
          </span>
          <span className={styles.text}>
            {toast.text}
            {toast.detail !== undefined && <span className={styles.detail}>{toast.detail}</span>}
          </span>
        </div>
      )}
    </div>,
    document.body,
  );
}
