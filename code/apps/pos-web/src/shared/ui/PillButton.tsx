import type { ButtonHTMLAttributes, ReactNode } from 'react';

import styles from './PillButton.module.css';
import { Spinner } from './Spinner';

interface PillButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  /** Shortcut hint after the label: "Enter", "Esc", "F12" (05 §B.11.1). */
  hint?: string;
  /** Dark when ready, grey otherwise; never disabled by readiness alone (05 §C.2.2). */
  ready?: boolean;
  busy?: boolean;
}

/** The 56 px primary pill of the sign-in, pairing and connectivity cards (POS v3 L190). */
export function PillButton({
  children,
  hint,
  ready = true,
  busy = false,
  className,
  ...rest
}: PillButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      aria-busy={busy || undefined}
      aria-keyshortcuts={hint}
      className={[styles.button, ready ? styles.ready : styles.idle, className]
        .filter(Boolean)
        .join(' ')}
    >
      {busy ? (
        <Spinner />
      ) : (
        <>
          {children}
          {hint !== undefined && <span className={styles.hint}>{hint}</span>}
        </>
      )}
    </button>
  );
}
