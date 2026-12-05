import { type ReactElement } from 'react';

import styles from './Toggle.module.css';

interface ToggleProps {
  checked: boolean;
  /** Visible text next to the track ("In stock" / "Out"). */
  label: string;
  /** Accessible name when the visible text alone is not enough ("Tomato in stock"). */
  ariaLabel?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** 40×24 switch (03 B.14): `role="switch"`, visible label text. */
export function Toggle({
  checked,
  label,
  ariaLabel,
  disabled,
  onChange,
}: ToggleProps): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={styles.toggle}
      onClick={() => {
        onChange(!checked);
      }}
    >
      <span className={styles.track} data-on={checked}>
        <span className={styles.knob} />
      </span>
      {label}
    </button>
  );
}
