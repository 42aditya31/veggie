import { billsFixtures } from '@vp/pos-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import { editPreview } from './edit-preview';

const bill = billsFixtures.detail; // Tomato 1.5 kg ₹60 · Banana 2 dozen ₹120 · Onion 2 kg ₹70 = ₹250

describe('edit preview (05 §C.8.6) — the same maths the server runs', () => {
  it('is unchanged with no new quantities', () => {
    const p = editPreview(bill, {});
    expect(p).toMatchObject({ changed: false, isVoid: false, deltaPaise: 0, totalPaise: 25_000 });
  });

  it('refunds when a line is removed', () => {
    const p = editPreview(bill, { 1: 0 });
    expect(p).toMatchObject({
      changed: true,
      isVoid: false,
      totalPaise: 19_000,
      deltaPaise: -6_000,
    });
    expect(p.lines[0]).toMatchObject({
      newQtyMilli: 0,
      removed: true,
      changed: true,
      amountPaise: 0,
    });
  });

  it('collects when a quantity goes up, at the captured price', () => {
    const p = editPreview(bill, { 1: 2_000 });
    expect(p.deltaPaise).toBe(2_000);
    expect(p.lines[0]?.amountPaise).toBe(8_000);
  });

  it('voids when every line goes', () => {
    expect(editPreview(bill, { 1: 0, 2: 0, 3: 0 })).toMatchObject({
      isVoid: true,
      totalPaise: 0,
      deltaPaise: -25_000,
    });
  });

  it('rounds the new total like the server (round off)', () => {
    // Tomato 1.235 kg at ₹40 = ₹49.40 → total ₹239.40 → ₹239.
    const p = editPreview(bill, { 1: 1_235 });
    expect(p).toMatchObject({ subtotalPaise: 23_940, totalPaise: 23_900, deltaPaise: -1_100 });
  });
});
