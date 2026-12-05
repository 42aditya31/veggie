import { Icon } from '@vp/ui-tokens/icons';

import { registerSearchInput, useCatalogView } from '../stores/catalog-view-store';
import styles from './SearchBox.module.css';

/** The top-bar search (05 §C.3.1 #3): Hinglish names; F2 focuses it, Enter adds the first match. */
export function SearchBox() {
  const search = useCatalogView((s) => s.search);
  const setSearch = useCatalogView((s) => s.setSearch);
  return (
    <label className={styles.box}>
      <span className={styles.icon}>
        <Icon name="search" />
      </span>
      <input
        ref={registerSearchInput}
        className={styles.input}
        data-search="products"
        aria-label="Search products"
        placeholder="Search product… (aloo, paneer)"
        value={search}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
      />
      <span className={styles.kbd}>F2</span>
    </label>
  );
}
