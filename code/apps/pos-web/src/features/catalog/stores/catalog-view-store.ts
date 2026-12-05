import { create } from 'zustand';

import type { CatalogTab } from '../lib/search';

/** What the product panel shows: the tab and the top-bar search text (05 §C.3.2–C.3.3). */
interface CatalogViewState {
  tab: CatalogTab;
  search: string;
  /** Tapping a tab clears the search ([Confirmed]). */
  setTab: (tab: CatalogTab) => void;
  setSearch: (search: string) => void;
}

export const useCatalogView = create<CatalogViewState>()((set) => ({
  tab: 'favourites',
  search: '',
  setTab: (tab) => {
    set({ tab, search: '' });
  },
  setSearch: (search) => {
    set({ search });
  },
}));

let searchInput: HTMLInputElement | null = null;

/** The search box registers itself so F2 can focus it and Enter-adds-first can blur it. */
export const registerSearchInput = (el: HTMLInputElement | null): void => {
  searchInput = el;
};
export const focusSearch = (): void => {
  searchInput?.focus();
};
export const blurSearch = (): void => {
  searchInput?.blur();
};

/** Tests only. */
export function resetCatalogView(): void {
  useCatalogView.setState({ tab: 'favourites', search: '' });
}
