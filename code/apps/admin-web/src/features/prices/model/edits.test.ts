import type { DailyCostsPreviewResponse, PricesResponse } from '@vp/admin-contracts';
import { pricesFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { bigLabel, countedEdits, draftItems, editsLabel, savedLabel } from './edits';

type Row = PricesResponse['items'][number];
const first = (rows: readonly Row[]): Row => {
  const [row] = rows;
  if (row === undefined) throw new Error('fixture has no rows');
  return row;
};
const tomato = first(pricesFixtures.listResponse.items); // cost 28, margin 40, price 39
const onion: Row = { ...tomato, productId: 2, name: 'Onion', costPaise: 2_000, pricePaise: 2_800 };
const managerTomato = first(pricesFixtures.listForManager.items);

describe('countedEdits — Owner (03 C.6, E1/E3)', () => {
  it('counts a valid draft that differs from the current cost, with the local price', () => {
    expect(countedEdits([tomato, onion], { 1: '30' }, undefined)).toEqual([
      {
        productId: 1,
        name: 'Tomato',
        costPaise: 3_000,
        oldCostPaise: 2_800,
        oldPricePaise: 3_900,
        newPricePaise: 4_200,
        priceChanges: true,
        big: false,
      },
    ]);
  });

  it('ignores blank, zero, junk and a draft equal to the current cost', () => {
    expect(countedEdits([tomato, onion], { 1: '28', 2: 'abc' }, undefined)).toEqual([]);
    expect(countedEdits([tomato], { 1: '0' }, undefined)).toEqual([]);
  });

  it('flags a change of more than 50 % as big', () => {
    expect(countedEdits([tomato], { 1: '43' }, undefined)[0]?.big).toBe(true);
    expect(countedEdits([tomato], { 1: '42' }, undefined)[0]?.big).toBe(false);
  });

  it('ignores drafts for products not in the list', () => {
    expect(countedEdits([tomato], { 99: '30' }, undefined)).toEqual([]);
  });
});

describe('countedEdits — Manager (cost hidden)', () => {
  const preview: DailyCostsPreviewResponse = pricesFixtures.previewForManager;

  it('counts nothing until the server preview has answered', () => {
    expect(countedEdits([managerTomato], { 1: '30' }, undefined)).toEqual([]);
  });

  it('uses the preview for counting, price and big change', () => {
    expect(countedEdits([managerTomato], { 1: '30' }, preview)).toEqual([
      {
        productId: 1,
        name: 'Tomato',
        costPaise: 3_000,
        oldCostPaise: undefined,
        oldPricePaise: 3_900,
        newPricePaise: 4_200,
        priceChanges: true,
        big: false,
      },
    ]);
    const notCounted = {
      ...preview,
      items: preview.items.map((i) => ({ ...i, counted: false })),
    };
    expect(countedEdits([managerTomato], { 1: '30' }, notCounted)).toEqual([]);
  });
});

describe('draftItems', () => {
  it('sends every parseable draft once, as paise', () => {
    expect(draftItems({ 1: '30', 2: '', 3: 'x', 4: '12.5' })).toEqual([
      { productId: 1, costPaise: 3_000 },
      { productId: 4, costPaise: 1_250 },
    ]);
  });
});

describe('labels (exact copy, 03 C.6)', () => {
  it('uses exact singulars', () => {
    expect(editsLabel(1, 1)).toBe('1 cost entered · 1 price changes');
    expect(editsLabel(2, 0)).toBe('2 costs entered · 0 prices change');
    expect(editsLabel(3, 2)).toBe('3 costs entered · 2 prices change');
    expect(bigLabel(1)).toBe('1 big change');
    expect(bigLabel(2)).toBe('2 big changes');
    expect(savedLabel(1)).toBe('1 cost saved · new prices live on the POS');
    expect(savedLabel(4)).toBe('4 costs saved · new prices live on the POS');
  });
});
