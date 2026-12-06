import { describe, expect, it } from 'vitest';

import { fullName, unitLabel, UNITS } from '../src';

describe('unitLabel (pos/data-model.md S7)', () => {
  it('prices kg and g products per kg', () => {
    expect(unitLabel('kg')).toBe('kg');
    expect(unitLabel('g')).toBe('kg');
  });

  it('shortens piece and packet, keeps bunch and dozen', () => {
    expect(unitLabel('piece')).toBe('pc');
    expect(unitLabel('packet')).toBe('pkt');
    expect(unitLabel('bunch')).toBe('bunch');
    expect(unitLabel('dozen')).toBe('dozen');
  });

  it('knows every unit', () => {
    expect(UNITS).toEqual(['kg', 'g', 'piece', 'bunch', 'dozen', 'packet']);
  });
});

describe('fullName (07 §4 labels)', () => {
  it('adds the local name in brackets', () => {
    expect(fullName('Potato', 'Aloo')).toBe('Potato (Aloo)');
  });

  it('is the name alone without a local name', () => {
    expect(fullName('Paneer', null)).toBe('Paneer');
    expect(fullName('Paneer', '')).toBe('Paneer');
    expect(fullName('Paneer', '   ')).toBe('Paneer');
  });
});
