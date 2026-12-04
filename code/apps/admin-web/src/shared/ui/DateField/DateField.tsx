import { type ReactElement, useId } from 'react';

import styles from '../TextField/TextField.module.css';

interface DateFieldProps {
  label: string;
  /** `YYYY-MM-DD`. */
  value: string;
  onChange: (value: string) => void;
  error?: boolean;
}

/** Native `type=date` field (03 B.14): shown per locale, value `YYYY-MM-DD`. */
export function DateField({ label, value, onChange, error = false }: DateFieldProps): ReactElement {
  const id = useId();
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={[styles.box, error ? styles.error : ''].filter(Boolean).join(' ')}>
        <input
          id={id}
          type="date"
          className={styles.input}
          value={value}
          aria-invalid={error || undefined}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </div>
    </div>
  );
}
