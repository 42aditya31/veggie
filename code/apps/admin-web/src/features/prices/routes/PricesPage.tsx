import type { PricesResponse } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';

import { useMeQuery } from '@/features/auth';
import { useCategoriesQuery } from '@/features/products';
import { isApiError } from '@/shared/api';
import { useDebouncedValue } from '@/shared/lib/use-debounced-value';
import {
  Button,
  ChipGroup,
  EmptyState,
  ErrorState,
  SearchPill,
  Skeleton,
  StickySaveBar,
  toastBus,
} from '@/shared/ui';

import type { PricesFilter } from '../api/keys';
import { useSetAvailability } from '../api/mutations';
import { usePreviewQuery, usePricesQuery } from '../api/queries';
import { CostRow } from '../components/CostRow';
import styles from '../components/Prices.module.css';
import { PricesHeader } from '../components/PricesHeader';
import { ReviewCostsModal } from '../components/ReviewCostsModal';
import { draftsStore, useDrafts } from '../model/drafts-store';
import { bigLabel, countedEdits, draftItems, editsLabel } from '../model/edits';

type Row = PricesResponse['items'][number];

const CategoryParam = z.coerce.number().int().positive();
const SEARCH_DEBOUNCE_MS = 300;
/** The Manager's live price: one preview call 400 ms after the last keystroke (03 C.6). */
const PREVIEW_DEBOUNCE_MS = 400;

/** `/prices?cat=&q=&review=1` (03 C.6). */
export default function PricesPage(): ReactElement | null {
  const me = useMeQuery().data;
  if (me === undefined) return null;
  return <PricesView userId={me.user.id} permissions={me.permissions} />;
}

function PricesView({
  userId,
  permissions,
}: {
  userId: number;
  permissions: readonly string[];
}): ReactElement {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const cat = CategoryParam.safeParse(params.get('cat') ?? undefined);
  const categoryId = cat.success ? cat.data : undefined;
  const urlQ = params.get('q') ?? '';
  const [searchText, setSearchText] = useState(urlQ);
  const q = useDebouncedValue(searchText.trim(), SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    if (q === urlQ) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (q === '') next.delete('q');
        else next.set('q', q);
        return next;
      },
      { replace: true },
    );
  }, [q, urlQ, setParams]);

  const filter: PricesFilter = {
    ...(categoryId === undefined ? {} : { categoryId }),
    ...(urlQ === '' ? {} : { q: urlQ }),
  };
  const all = usePricesQuery({});
  const list = usePricesQuery(filter);
  const categories = useCategoriesQuery();
  const drafts = useDrafts(userId);
  const availability = useSetAvailability();

  const canSeeCost = permissions.includes('finance:view_cost_profit');
  const allRows = useMemo(() => all.data?.items ?? [], [all.data]);
  const rowsById = useMemo(() => new Map(allRows.map((r) => [r.productId, r])), [allRows]);
  // Keyed on the product ids, not the row objects: a refetch with the same products must not
  // restart the preview debounce (and flash every drafted row's spinner).
  const rowIdsKey = allRows.map((r) => r.productId).join(',');
  const typed = useMemo(() => {
    const ids = new Set(rowIdsKey.split(',').map(Number));
    return draftItems(drafts).filter((i) => ids.has(i.productId));
  }, [drafts, rowIdsKey]);
  const debouncedTyped = useDebouncedValue(typed, PREVIEW_DEBOUNCE_MS);
  const live = usePreviewQuery(debouncedTyped, !canSeeCost);
  const settled = debouncedTyped === typed && !live.isFetching;
  const edits = countedEdits(allRows, drafts, canSeeCost ? undefined : freshPreview());
  const editsById = new Map(edits.map((e) => [e.productId, e]));
  const pricesChange = edits.filter((e) => e.priceChanges).length;
  const bigCount = edits.filter((e) => e.big).length;
  const previewFailed = !canSeeCost && live.isError && typed.length > 0;

  /**
   * The preview answers for the costs typed 400 ms ago; a row whose draft has changed since then
   * (or placeholder data of an older request) is pending, never priced from the old cost.
   */
  function freshPreview() {
    if (!live.data || live.isPlaceholderData) return undefined;
    const now = new Map(typed.map((i) => [i.productId, i.costPaise]));
    const asked = new Map(debouncedTyped.map((i) => [i.productId, i.costPaise]));
    return {
      ...live.data,
      items: live.data.items.filter((item) => {
        const cost = now.get(item.productId);
        return cost !== undefined && cost === asked.get(item.productId);
      }),
    };
  }

  const hasDrafts = Object.keys(drafts).length > 0;
  useEffect(() => {
    if (!hasDrafts) return;
    // Drafts live in memory only: ask before a reload or a closed tab loses them (03 B.7).
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [hasDrafts]);

  const [flash, setFlash] = useState<{ ids: number[]; at: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const reviewItems = canSeeCost
    ? edits.map((e) => ({ productId: e.productId, costPaise: e.costPaise }))
    : typed;
  const reviewParam = params.get('review') === '1';
  const reviewOpen = reviewParam && reviewItems.length > 0;
  const setReview = (open: boolean) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (open) next.set('review', '1');
        else next.delete('review');
        return next;
      },
      { replace: !open },
    );
  };
  // `?review=1` with nothing to review (a reload lost the drafts, or a save just cleared them)
  // is dropped, so the next typed cost never pops the review open.
  const staleReview = reviewParam && all.data !== undefined && reviewItems.length === 0;
  useEffect(() => {
    if (!staleReview) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('review');
        return next;
      },
      { replace: true },
    );
  }, [staleReview, setParams]);

  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const inputs = [
      ...(gridRef.current?.querySelectorAll<HTMLInputElement>('[data-cost-input]') ?? []),
    ];
    const next = inputs[inputs.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)];
    if (next) {
      next.focus();
      next.select();
    }
  };

  const onEditMargins = () => {
    if (permissions.includes('products:edit_pricing')) void navigate('/products?drawer=margins');
    else toastBus.show({ tone: 'lock', text: 'Only the owner can change margins' });
  };

  const rowFlash = (productId: number): CSSProperties | undefined => {
    const index = flash?.ids.indexOf(productId) ?? -1;
    if (flash === null || index < 0) return undefined;
    return { animation: `vpLeaf 600ms ease ${String(index * 20)}ms both` };
  };

  let gridBody: ReactElement;
  if (list.isError && !list.data) {
    gridBody = (
      <ErrorState
        onRetry={() => void list.refetch()}
        requestId={isApiError(list.error) ? list.error.requestId : null}
      />
    );
  } else if (!list.data) {
    gridBody = (
      <>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={styles.skeletonRow}>
            <Skeleton width="40%" height={16} />
          </div>
        ))}
      </>
    );
  } else if (list.data.items.length === 0) {
    gridBody = <EmptyState compact title="No products match." />;
  } else {
    gridBody = (
      <>
        {list.data.items.map((row: Row) => (
          <CostRow
            key={row.productId}
            row={row}
            draft={drafts[row.productId] ?? ''}
            edit={editsById.get(row.productId)}
            pricing={!canSeeCost && !settled && typed.some((t) => t.productId === row.productId)}
            canToggle={permissions.includes('prices:toggle_availability')}
            flash={rowFlash(row.productId)}
            onDraft={(text) => {
              draftsStore.set(userId, row.productId, text);
            }}
            onToggle={(available) => {
              availability.mutate({ productId: row.productId, available });
            }}
            onEnter={onEnter}
          />
        ))}
      </>
    );
  }

  return (
    <div className={styles.page}>
      <PricesHeader summary={all.data?.summary} onEditMargins={onEditMargins} />
      <div className={styles.toolbar}>
        <SearchPill placeholder="Find a product" value={searchText} onChange={setSearchText} />
        <ChipGroup<number | null>
          label="Category"
          value={categoryId ?? null}
          onChange={(value) => {
            setParams((prev) => {
              const next = new URLSearchParams(prev);
              if (value === null) next.delete('cat');
              else next.set('cat', String(value));
              return next;
            });
          }}
          options={[
            { value: null, label: 'All' },
            ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        <span className={styles.spacer} />
        <span className={styles.hint}>Type the cost, Enter moves down</span>
      </div>
      <div className={`${styles.gridCard} vp-thin`}>
        <div ref={gridRef} role="table" aria-label="Today's costs" className={styles.grid}>
          <div role="row" className={styles.headRow}>
            <span role="columnheader">Product</span>
            <span role="columnheader" className={styles.right}>
              Last cost
            </span>
            <span role="columnheader">Today&apos;s cost</span>
            <span role="columnheader">Margin</span>
            <span role="columnheader" className={styles.right}>
              Selling price
            </span>
            <span role="columnheader" className={styles.right}>
              Stock
            </span>
          </div>
          {gridBody}
        </div>
      </div>
      {edits.length > 0 || previewFailed ? (
        <StickySaveBar label="Unsaved costs">
          <span className={styles.barText}>
            {previewFailed && edits.length === 0
              ? 'Prices are checked when you review.'
              : editsLabel(edits.length, pricesChange)}
          </span>
          {bigCount > 0 ? (
            <span className={styles.bigChip}>
              <Icon name="alert" />
              {bigLabel(bigCount)}
            </span>
          ) : null}
          <span className={styles.spacer} />
          <Button
            variant="ghost"
            size={44}
            onClick={() => {
              draftsStore.clear();
            }}
          >
            Discard
          </Button>
          <Button
            size={44}
            onClick={() => {
              setReview(true);
            }}
          >
            Review &amp; save
          </Button>
        </StickySaveBar>
      ) : null}
      {reviewOpen ? (
        <ReviewCostsModal
          items={reviewItems}
          rows={rowsById}
          canSeeCost={canSeeCost}
          fallbackTitle={editsLabel(edits.length, pricesChange)}
          onClose={() => {
            setReview(false);
          }}
          onSaved={(savedIds, doneIds) => {
            draftsStore.remove(doneIds);
            setFlash({ ids: savedIds, at: Date.now() });
            setReview(false);
          }}
          onArchived={(productId) => {
            if (productId !== null) draftsStore.remove([productId]);
            setReview(false);
          }}
        />
      ) : null}
    </div>
  );
}
