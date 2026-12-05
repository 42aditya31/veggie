import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement } from 'react';

import { Bell } from './Bell';
import styles from './TopBar.module.css';

/** Search is a placeholder in v3: shown, never focusable or active (03 B.6, D2). */
function SearchPillPlaceholder(): ReactElement {
  return (
    <div
      className={styles.search}
      aria-disabled="true"
      tabIndex={-1}
      title="Search comes in a later version"
    >
      <Icon name="search" className={styles.searchIcon} />
      <span className={styles.placeholder}>Search bills, products, customers</span>
      <kbd className={styles.kbd}>Ctrl K</kbd>
    </div>
  );
}

/** 64 px header: page title (also the document title), the search placeholder and the bell. */
export function TopBar({ title }: { title: string }): ReactElement {
  return (
    <header className={styles.bar}>
      <title>{`${title} · Veggie Point Admin`}</title>
      <h1 className={styles.title}>{title}</h1>
      <SearchPillPlaceholder />
      <span className={styles.spacer} />
      <Bell />
    </header>
  );
}
