import { useCatalog } from '../api/use-catalog';
import { useCatalogView } from '../stores/catalog-view-store';
import styles from './CategoryTabs.module.css';

/** "Favourites" first with its dot, then categories by `sortOrder`; none highlighted while searching. */
export function CategoryTabs() {
  const categories = useCatalog().data?.categories ?? [];
  const tab = useCatalogView((s) => s.tab);
  const searching = useCatalogView((s) => s.search.trim() !== '');
  const setTab = useCatalogView((s) => s.setTab);
  const tabs = [
    { id: 'favourites' as const, name: 'Favourites' },
    ...categories.map((c) => ({ id: c.id, name: c.name })),
  ];
  return (
    <div className={styles.tabs} role="tablist" aria-label="Categories">
      {tabs.map((t) => {
        const on = !searching && tab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            className={on ? styles.on : styles.off}
            onClick={() => {
              setTab(t.id);
            }}
          >
            {t.id === 'favourites' && <span className={styles.dot} aria-hidden />}
            {t.name}
          </button>
        );
      })}
    </div>
  );
}
