import { type ProductDto, type ProductPhoto, ProductUnit } from '@vp/admin-contracts';

import { versionOf } from '@/shared/version';

import type { ProductRow } from './products.repository';

/** A product as the API returns it (04 §C.4); cost, margin and earnings only with `showCost` (‡). */
export function toProductDto(
  row: ProductRow,
  showCost: boolean,
  photos: readonly ProductPhoto[],
): ProductDto {
  return {
    id: row.id,
    name: row.name,
    nameHi: row.name_hi,
    nameDev: row.name_dev,
    categoryId: row.category_id,
    unit: ProductUnit.parse(row.unit),
    pricePaise: row.price_paise,
    ...(showCost
      ? {
          costPaise: row.cost_paise,
          marginPct: row.margin_pct,
          earnPerUnitPaise: row.price_paise - row.cost_paise,
        }
      : {}),
    mrpPaise: row.mrp_paise,
    trackStock: row.track_stock,
    onHandMilli: row.track_stock ? row.on_hand_milli : null,
    available: row.available,
    favourite: row.favourite,
    mismatch: row.mismatch,
    icon: row.icon,
    priceChangedAt: row.price_changed_at?.toISOString() ?? null,
    photos: [...photos],
    version: versionOf(row.updated_at),
  };
}

/** "Out of stock": tracked with nothing on hand, or untracked and marked out (04 #14). */
export const isOutOfStock = (row: ProductRow): boolean =>
  row.track_stock ? row.on_hand_milli <= 0 : !row.available;
