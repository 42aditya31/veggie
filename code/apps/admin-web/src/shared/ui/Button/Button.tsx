import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type ComponentPropsWithRef, type ReactElement } from 'react';

import { Spinner } from '../Spinner/Spinner';
import styles from './Button.module.css';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger' | 'dangerGhost';
  /** 32 / 40 (default) / 44 forms / 48 / 52 login (03 C.3). */
  size?: 32 | 40 | 44 | 48 | 52;
  /** Keeps the width, shows a spinner and blocks clicks. */
  loading?: boolean;
  fullWidth?: boolean;
  icon?: IconName;
}

export function Button({
  variant = 'primary',
  size = 40,
  loading = false,
  fullWidth = false,
  icon,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps): ReactElement {
  const classes = [
    styles.button,
    styles[variant],
    styles[`h${size}`],
    fullWidth ? styles.full : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      {...rest}
      type={type}
      className={classes}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
    >
      <span className={loading ? styles.hidden : styles.content}>
        {icon && <Icon name={icon} className={styles.icon} />}
        {children}
      </span>
      {loading && (
        <span className={styles.spinner}>
          <Spinner size={size >= 48 ? 20 : 16} />
        </span>
      )}
    </button>
  );
}
