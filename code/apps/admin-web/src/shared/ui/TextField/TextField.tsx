import { type ComponentPropsWithRef, type ReactElement, useId } from 'react';

import styles from './TextField.module.css';

export interface TextFieldProps extends Omit<ComponentPropsWithRef<'input'>, 'id'> {
  label: string;
  /** Fixed text before the value, e.g. "+91" or "₹". */
  affix?: string;
  /** Fixed text after the value, e.g. "%" or a unit. */
  suffix?: string;
  /** Keeps the label for assistive tech only, where the design shows none (03 B.14). */
  hideLabel?: boolean;
  error?: boolean;
}

/** 44 px input with its label above (03 C.3). The label is always rendered. */
export function TextField({
  label,
  affix,
  suffix,
  hideLabel = false,
  error = false,
  className,
  ...rest
}: TextFieldProps): ReactElement {
  const id = useId();
  return (
    <div className={[styles.field, className ?? ''].filter(Boolean).join(' ')}>
      <label className={hideLabel ? 'vp-visually-hidden' : styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={[styles.box, error ? styles.error : ''].filter(Boolean).join(' ')}>
        {affix !== undefined && (
          <span className={styles.affix} aria-hidden="true">
            {affix}
          </span>
        )}
        <input {...rest} id={id} className={styles.input} aria-invalid={error || undefined} />
        {suffix !== undefined && (
          <span className={styles.affix} aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
