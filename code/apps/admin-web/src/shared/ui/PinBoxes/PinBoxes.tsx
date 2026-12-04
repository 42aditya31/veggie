import { type ComponentPropsWithRef, type ReactElement } from 'react';

import styles from './PinBoxes.module.css';

export interface PinBoxesProps extends Omit<ComponentPropsWithRef<'input'>, 'value' | 'onChange'> {
  label: string;
  length: number;
  value: string;
  onChange: (value: string) => void;
  error?: boolean;
  /** Change it to replay the error shake (vpShakeA/B alternate so the animation restarts). */
  shakeKey?: number;
}

/**
 * PIN entry (03 C.3): one real numeric input, visually replaced by N boxes with dots. Typing and
 * pasting keep digits only, at most `length`.
 */
export function PinBoxes({
  label,
  length,
  value,
  onChange,
  error = false,
  shakeKey = 0,
  className,
  ...rest
}: PinBoxesProps): ReactElement {
  const shake = shakeKey === 0 ? '' : shakeKey % 2 === 0 ? styles.shakeB : styles.shakeA;
  const active = Math.min(value.length, length - 1);
  return (
    <div
      className={[styles.wrap, shake, error ? styles.error : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <input
        {...rest}
        className={styles.input}
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        aria-invalid={error || undefined}
        maxLength={64}
        value={value}
        onChange={(event) => {
          onChange(event.target.value.replace(/\D/g, '').slice(0, length));
        }}
      />
      {Array.from({ length }, (_, i) => (
        <span
          // Boxes are positions, never reordered.
          key={i}
          className={[styles.box, i === active ? styles.active : ''].filter(Boolean).join(' ')}
          data-pin-box=""
          data-filled={i < value.length}
          aria-hidden="true"
        >
          {i < value.length && <span className={styles.dot} />}
        </span>
      ))}
    </div>
  );
}
