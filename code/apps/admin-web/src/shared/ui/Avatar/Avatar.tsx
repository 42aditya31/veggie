import { type ReactElement } from 'react';

import styles from './Avatar.module.css';

/** First letters of the first two words, with a leading "Mr. " dropped (03 C.3). */
export function initials(name: string): string {
  const words = name
    .trim()
    .replace(/^Mr\.\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

/** Initials disc. Decorative: the name is always shown as text next to it. */
export function Avatar({
  name,
  size = 36,
}: {
  name: string;
  size?: 36 | 40 | 44 | 52;
}): ReactElement {
  return (
    <span className={styles.avatar} style={{ width: size, height: size }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
