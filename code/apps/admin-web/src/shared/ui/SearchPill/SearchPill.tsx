import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement } from 'react';

import styles from './SearchPill.module.css';

interface SearchPillProps {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}

/** 40 px toolbar search (03 B.14), named by its placeholder text. */
export function SearchPill({ placeholder, value, onChange }: SearchPillProps): ReactElement {
  return (
    <label className={styles.pill}>
      <Icon name="search" className={styles.icon} />
      <input
        type="search"
        className={styles.input}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}
