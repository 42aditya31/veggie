import { describe, expect, it } from 'vitest';

import { weightResult } from './weight-calc';

describe('weight calculation (05 §C.4.2)', () => {
  it('uses the net scale weight', () => {
    expect(
      weightResult({ source: 'scale', mode: 'kg', entry: '', pricePaise: 4000, netMilli: 1235 }),
    ).toEqual({
      qtyMilli: 1235,
      amountPaise: 4940,
      entryMode: 'scale',
    });
  });

  it('reads kg and grams entries', () => {
    expect(
      weightResult({ source: 'manual', mode: 'kg', entry: '1.25', pricePaise: 4000, netMilli: 0 }),
    ).toMatchObject({
      qtyMilli: 1250,
      amountPaise: 5000,
      entryMode: 'typed_weight',
    });
    expect(
      weightResult({ source: 'manual', mode: 'g', entry: '250', pricePaise: 4000, netMilli: 0 })
        .qtyMilli,
    ).toBe(250);
    expect(
      weightResult({ source: 'manual', mode: 'g', entry: '250.5', pricePaise: 4000, netMilli: 0 })
        .qtyMilli,
    ).toBe(251);
  });

  it('turns a ₹ amount into a quantity and shows the computed amount, not the typed one (OD-34)', () => {
    // Ginger ₹120/kg, "25" → 208 g · ₹24.96 (05 §C.4.2 example).
    expect(
      weightResult({ source: 'manual', mode: 'amt', entry: '25', pricePaise: 12_000, netMilli: 0 }),
    ).toEqual({
      qtyMilli: 208,
      amountPaise: 2496,
      entryMode: 'typed_amount',
    });
  });

  it('is zero for an empty entry', () => {
    expect(
      weightResult({ source: 'manual', mode: 'kg', entry: '', pricePaise: 4000, netMilli: 0 }),
    ).toMatchObject({
      qtyMilli: 0,
      amountPaise: 0,
    });
  });
});
