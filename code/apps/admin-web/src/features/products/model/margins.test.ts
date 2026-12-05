import type { ProductDto } from '@vp/admin-contracts';
import { productsFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { changedMargins, marginRow, marginsStatus } from './margins';

const tomato: ProductDto = productsFixtures.productForOwner;
const onion: ProductDto = { ...tomato, id: 2, name: 'Onion', costPaise: 2_000, marginPct: 40 };

describe('marginRow', () => {
  it('shows the saved margin and its price until a draft is typed', () => {
    expect(marginRow(tomato, {})).toEqual({
      text: '40',
      marginPct: 40,
      changed: false,
      pricePaise: 3_900,
      earnPaise: 1_100,
    });
  });

  it('works out the price for a changed draft', () => {
    expect(marginRow(tomato, { 1: '50' })).toMatchObject({
      changed: true,
      pricePaise: 4_200,
      earnPaise: 1_400,
    });
  });

  it('has no price for a blank margin', () => {
    expect(marginRow(tomato, { 1: '' })).toMatchObject({
      marginPct: null,
      pricePaise: null,
      earnPaise: null,
    });
  });
});

describe('marginsStatus (footer copy, exact singulars)', () => {
  it('counts blanks first, then changes', () => {
    expect(marginsStatus([tomato, onion], { 1: '', 2: '' })).toBe('2 products missing a margin');
    expect(marginsStatus([tomato, onion], { 1: '' })).toBe('1 product missing a margin');
    expect(marginsStatus([tomato, onion], { 1: '45' })).toBe(
      '1 product changed · prices update on save',
    );
    expect(marginsStatus([tomato, onion], { 1: '45', 2: '41' })).toBe(
      '2 products changed · prices update on save',
    );
    expect(marginsStatus([tomato, onion], { 1: '40' })).toBe('No changes yet');
  });
});

describe('changedMargins', () => {
  it('lists only changed, valid margins', () => {
    expect(changedMargins([tomato, onion], { 1: '45', 2: '40' })).toEqual([
      { productId: 1, marginPct: 45 },
    ]);
  });
});
