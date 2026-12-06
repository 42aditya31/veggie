import { Logo } from '@vp/ui-tokens/logo';

import styles from './MonogramTile.module.css';

/** The forest tile with the reversed monogram (POS v3 L28, L180): 40 px top bar, 48 px cards. */
export function MonogramTile({ size }: { size: 40 | 48 | 64 }) {
  const mark = size === 40 ? 22 : 26;
  return (
    <span
      className={styles.tile}
      style={{ width: size, height: size, borderRadius: size === 40 ? 12 : 14 }}
    >
      <Logo size={size === 64 ? 34 : mark} mark="monogram" variant="reversed" />
    </span>
  );
}
