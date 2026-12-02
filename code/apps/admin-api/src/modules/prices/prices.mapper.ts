import { type PricesResponse, ProductUnit } from '@vp/admin-contracts';
import { businessDate } from '@vp/domain';

import { versionOf } from '@/shared/version';

import type { PricesRepository } from './prices.repository';

type PriceListRow = Awaited<ReturnType<PricesRepository['listed']>>[number];

/** "Updated today" (OD-24): the price changed today, or today's cost was entered. */
export const isUpdatedToday = (row: PriceListRow, today: string): boolean =>
  row.cost_entered_today ||
  (row.price_changed_at !== null && businessDate(row.price_changed_at) === today);

/** A price grid row (04 #9); cost and margin only with `showCost` (‡). */
export function toPriceRow(
  row: PriceListRow,
  today: string,
  showCost: boolean,
): PricesResponse['items'][number] {
  return {
    productId: row.id,
    name: row.name,
    nameHi: row.name_hi,
    nameDev: row.name_dev,
    unit: ProductUnit.parse(row.unit),
    categoryId: row.category_id,
    icon: row.icon,
    pricePaise: row.price_paise,
    ...(showCost ? { costPaise: row.cost_paise, marginPct: row.margin_pct } : {}),
    trackStock: row.track_stock,
    onHandMilli: row.track_stock ? row.on_hand_milli : null,
    available: row.available,
    updatedToday: isUpdatedToday(row, today),
    priceChangedAt: row.price_changed_at?.toISOString() ?? null,
    version: versionOf(row.updated_at),
  };
}
