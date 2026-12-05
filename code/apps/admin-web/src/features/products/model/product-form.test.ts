import type { ProductDto } from '@vp/admin-contracts';
import { productsFixtures } from '@vp/admin-contracts/fixtures';
import { describe, expect, it } from 'vitest';

import {
  acceptMarginText,
  acceptMoneyText,
  acceptQtyText,
  formFromProduct,
  isFormDirty,
  mrpExceeded,
  newProductForm,
  parseQtyInput,
  previewPrice,
  toCreateRequest,
  toUpdateRequest,
  validateProduct,
} from './product-form';

const tomato: ProductDto = productsFixtures.productForOwner;
const managerTomato: ProductDto = productsFixtures.productForManager;
const owner = { canPrice: true, canStock: true };
const manager = { canPrice: false, canStock: true };

describe('formFromProduct / newProductForm', () => {
  it('fills the form as typed text', () => {
    expect(formFromProduct(tomato)).toEqual({
      name: 'Tomato',
      nameHi: 'Tamatar',
      categoryId: 1,
      unit: 'kg',
      cost: '28',
      margin: '40',
      mrp: '',
      trackStock: true,
      stock: '18.5',
      favourite: true,
    });
  });

  it('leaves cost and margin blank for the Manager', () => {
    const form = formFromProduct(managerTomato);
    expect(form.cost).toBe('');
    expect(form.margin).toBe('');
  });

  it('defaults a new product: category, kg, margin 40, tracking on (03 C.7)', () => {
    expect(newProductForm(1)).toEqual({
      name: '',
      nameHi: '',
      categoryId: 1,
      unit: 'kg',
      cost: '',
      margin: '40',
      mrp: '',
      trackStock: true,
      stock: '',
      favourite: false,
    });
  });
});

describe('previewPrice (C.7 price preview rule)', () => {
  it('keeps the current price while neither cost nor margin changed', () => {
    expect(previewPrice(formFromProduct(tomato), tomato, true)).toBe(3_900);
  });

  it('works the price out when cost or margin changes', () => {
    expect(previewPrice({ ...formFromProduct(tomato), cost: '30' }, tomato, true)).toBe(4_200);
    expect(previewPrice({ ...formFromProduct(tomato), margin: '50' }, tomato, true)).toBe(4_200);
  });

  it('falls back to the current price (edit) or null (new) when the inputs are not usable', () => {
    expect(previewPrice({ ...formFromProduct(tomato), cost: '' }, tomato, true)).toBe(3_900);
    expect(previewPrice(newProductForm(1), undefined, true)).toBeNull();
    expect(previewPrice({ ...newProductForm(1), cost: '28' }, undefined, true)).toBe(3_900);
  });

  it('is always the current price for the Manager', () => {
    expect(previewPrice(formFromProduct(managerTomato), managerTomato, false)).toBe(3_900);
  });
});

describe('validateProduct (first failing rule, exact copy)', () => {
  const check = (patch: Partial<ReturnType<typeof newProductForm>>, access = owner) => {
    const form = { ...newProductForm(1), cost: '28', ...patch };
    return validateProduct(form, access, previewPrice(form, undefined, access.canPrice));
  };

  it('walks the design order', () => {
    expect(check({ name: '  ', cost: '' })).toBe('Add a name.');
    expect(check({ name: 'Tomato', cost: '' })).toBe("Add today's cost.");
    expect(check({ name: 'Tomato', cost: '0' })).toBe("Add today's cost.");
    expect(check({ name: 'Tomato', margin: '' })).toBe('Set the margin.');
    expect(check({ name: 'Tomato', margin: '1001' })).toBe('Set the margin.');
    expect(check({ name: 'Tomato', mrp: 'abc' })).toBe('Enter a valid MRP.');
    expect(check({ name: 'Tomato', mrp: '35' })).toBe(
      'Price goes above MRP ₹35. Lower the margin.',
    );
    expect(check({ name: 'Tomato', mrp: '39' })).toBeNull();
  });

  it('checks only the name (and a typed MRP) for the Manager', () => {
    expect(check({ name: '', cost: '' }, manager)).toBe('Add a name.');
    expect(check({ name: 'Tomato', cost: '', margin: '' }, manager)).toBeNull();
  });

  it('leaves an untouched negative stock alone (a sale may take stock below zero)', () => {
    const negative = { ...tomato, onHandMilli: -500 };
    const initial = formFromProduct(negative);
    expect(initial.stock).toBe('-0.5');
    const form = { ...initial, name: 'Desi tomato' };
    expect(validateProduct(form, owner, previewPrice(form, negative, true), initial)).toBeNull();
    expect(toUpdateRequest(form, negative, owner)).toEqual({ name: 'Desi tomato' });
    const typed = { ...initial, stock: '1.2345' };
    expect(validateProduct(typed, owner, previewPrice(typed, negative, true), initial)).toBe(
      'Enter the stock on hand.',
    );
  });

  it('refuses an unreadable stock on hand', () => {
    expect(check({ name: 'Tomato', stock: '1.2345' })).toBe('Enter the stock on hand.');
  });
});

describe('mrpExceeded', () => {
  it('is true only when an MRP is set and the price goes above it', () => {
    expect(mrpExceeded({ ...newProductForm(1), mrp: '35' }, 3_900)).toBe(true);
    expect(mrpExceeded({ ...newProductForm(1), mrp: '' }, 3_900)).toBe(false);
    expect(mrpExceeded({ ...newProductForm(1), mrp: '40' }, 3_900)).toBe(false);
  });
});

describe('parseQtyInput', () => {
  it('allows 3 decimals for kg and gram items, whole numbers otherwise', () => {
    expect(parseQtyInput('18.5', 'kg')).toBe(18_500);
    expect(parseQtyInput('0.255', 'g')).toBe(255);
    expect(parseQtyInput('12', 'piece')).toBe(12_000);
    expect(parseQtyInput('1.5', 'piece')).toBeNull();
    expect(parseQtyInput('1.2345', 'kg')).toBeNull();
    expect(parseQtyInput('', 'kg')).toBeNull();
  });
});

describe('toCreateRequest', () => {
  it('builds the #16 body, blank stock as 0', () => {
    expect(
      toCreateRequest({ ...newProductForm(1), name: ' Tomato ', nameHi: 'Tamatar', cost: '28' }),
    ).toEqual({
      name: 'Tomato',
      nameHi: 'Tamatar',
      categoryId: 1,
      unit: 'kg',
      costPaise: 2_800,
      marginPct: 40,
      trackStock: true,
      onHandMilli: 0,
      favourite: false,
    });
  });

  it('sends the MRP when set and no stock when untracked', () => {
    const body = toCreateRequest({
      ...newProductForm(1),
      name: 'Ghee',
      unit: 'packet',
      cost: '500',
      mrp: '650',
      trackStock: false,
    });
    expect(body.mrpPaise).toBe(65_000);
    expect(body).not.toHaveProperty('onHandMilli');
  });
});

describe('toUpdateRequest (dirty fields only)', () => {
  it('sends nothing when nothing changed', () => {
    expect(toUpdateRequest(formFromProduct(tomato), tomato, owner)).toEqual({});
  });

  it('sends only the changed fields', () => {
    const form = { ...formFromProduct(tomato), name: 'Desi tomato', margin: '45', mrp: '60' };
    expect(toUpdateRequest(form, tomato, owner)).toEqual({
      name: 'Desi tomato',
      marginPct: 45,
      mrpPaise: 6_000,
    });
  });

  it('clears the MRP with null and records a stock count', () => {
    const withMrp = { ...tomato, mrpPaise: 6_000 };
    const form = { ...formFromProduct(withMrp), mrp: '', stock: '20' };
    expect(toUpdateRequest(form, withMrp, owner)).toEqual({ mrpPaise: null, onHandMilli: 20_000 });
  });

  it('never sends cost or margin for the Manager, nor stock without stock:adjust', () => {
    const form = { ...formFromProduct(managerTomato), cost: '30', margin: '50', stock: '3' };
    expect(toUpdateRequest(form, managerTomato, manager)).toEqual({ onHandMilli: 3_000 });
    expect(toUpdateRequest(form, managerTomato, { canPrice: false, canStock: false })).toEqual({});
  });

  it('does not send a stock count while tracking is off', () => {
    const form = { ...formFromProduct(tomato), trackStock: false, stock: '3' };
    expect(toUpdateRequest(form, tomato, owner)).toEqual({ trackStock: false });
  });
});

describe('isFormDirty', () => {
  it('compares against the form the drawer opened with', () => {
    const initial = formFromProduct(tomato);
    expect(isFormDirty(initial, formFromProduct(tomato))).toBe(false);
    expect(isFormDirty({ ...initial, favourite: false }, initial)).toBe(true);
  });
});

describe('typing filters (03 B.9 money / quantity input)', () => {
  it('money: digits with up to 2 decimals; grouping and ₹ stripped; anything else refused', () => {
    expect(acceptMoneyText('28.5')).toBe('28.5');
    expect(acceptMoneyText('₹ 1,200.50')).toBe('1200.50');
    expect(acceptMoneyText('')).toBe('');
    expect(acceptMoneyText('28.555')).toBeNull();
    expect(acceptMoneyText('-5')).toBeNull();
    expect(acceptMoneyText('abc')).toBeNull();
  });

  it('margin: whole numbers, at most 4 digits', () => {
    expect(acceptMarginText('45')).toBe('45');
    expect(acceptMarginText('')).toBe('');
    expect(acceptMarginText('4.5')).toBeNull();
    expect(acceptMarginText('12345')).toBeNull();
  });

  it('quantity: 3 decimals for kg and gram items, whole numbers otherwise', () => {
    expect(acceptQtyText('1.25', 'kg')).toBe('1.25');
    expect(acceptQtyText('1.', 'g')).toBe('1.');
    expect(acceptQtyText('1.5', 'dozen')).toBeNull();
    expect(acceptQtyText('-1', 'kg')).toBeNull();
  });
});
