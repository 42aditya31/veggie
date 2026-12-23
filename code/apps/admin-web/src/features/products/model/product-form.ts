import {
  MAX_MARGIN_PCT,
  type CreateProductRequest,
  type ProductDto,
  type ProductPhoto,
  type ProductUnit,
  type UpdateProductRequest,
} from '@vp/admin-contracts';
import { formatInr, formatQtyNumber, formatRupeesPlain, priceFromCost } from '@vp/domain';

import { parseInrInput } from '@/shared/lib/format';

/**
 * The Product drawer's form (03 C.7), as typed: money, margin and stock stay strings until save.
 * Ruling: React Hook Form is not an approved dependency yet; this is the input-shaped model and
 * its validators, with the product copy in the design's order.
 */
export interface ProductForm {
  name: string;
  nameHi: string;
  categoryId: number;
  unit: ProductUnit;
  cost: string;
  margin: string;
  mrp: string;
  trackStock: boolean;
  stock: string;
  favourite: boolean;
  /** Up to 3, main first (spec 16): uploaded from the photo popup, saved with the product. */
  photos: readonly ProductPhoto[];
}

/** What the signed-in user may change: cost/margin (`products:edit_pricing`), stock (`stock:adjust`). */
export interface FormAccess {
  canPrice: boolean;
  canStock: boolean;
}

export function formFromProduct(p: ProductDto): ProductForm {
  return {
    name: p.name,
    nameHi: p.nameHi,
    categoryId: p.categoryId,
    unit: p.unit,
    cost: p.costPaise === undefined ? '' : formatRupeesPlain(p.costPaise),
    margin: p.marginPct === undefined ? '' : String(p.marginPct),
    mrp: p.mrpPaise === null ? '' : formatRupeesPlain(p.mrpPaise),
    trackStock: p.trackStock,
    stock: p.onHandMilli === null ? '' : formatQtyNumber(p.onHandMilli),
    favourite: p.favourite,
    photos: p.photos,
  };
}

/** "Add product" defaults: the first category, kg, margin 40, tracking on (03 C.7). */
export function newProductForm(categoryId: number): ProductForm {
  return {
    name: '',
    nameHi: '',
    categoryId,
    unit: 'kg',
    cost: '',
    margin: '40',
    mrp: '',
    trackStock: true,
    stock: '',
    favourite: false,
    photos: [],
  };
}

/** A whole-number margin 0–1 000 %, or null. */
export function parseMarginInput(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= MAX_MARGIN_PCT ? value : null;
}

/** Stock as typed → milli-units: ≤ 3 decimals for kg / gram items, whole numbers otherwise. */
export function parseQtyInput(text: string, unit: ProductUnit): number | null {
  const pattern = unit === 'kg' || unit === 'g' ? /^(\d{1,7})(?:\.(\d{0,3}))?$/ : /^(\d{1,7})$/;
  const match = pattern.exec(text.trim());
  if (!match) return null;
  const [, whole = '', fraction = ''] = match;
  return Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
}

const parseMrp = (text: string): number | null => (text.trim() === '' ? null : parseInrInput(text));

/**
 * Selling price shown in the drawer (03 C.7 [Confirmed]): editing with cost and margin unchanged
 * keeps the current price (no re-rounding); otherwise cost > 0 and margin ≥ 0 give
 * `priceFromCost`; else the current price (edit) or null ("—", new). The Manager always sees the
 * current price.
 */
export function previewPrice(
  form: ProductForm,
  base: ProductDto | undefined,
  canPrice: boolean,
): number | null {
  const current = base?.pricePaise ?? null;
  if (!canPrice) return current;
  if (base) {
    const initial = formFromProduct(base);
    if (form.cost === initial.cost && form.margin === initial.margin) return current;
  }
  const cost = parseInrInput(form.cost);
  const margin = parseMarginInput(form.margin);
  return cost !== null && margin !== null ? priceFromCost(cost, margin) : current;
}

/** Cost and margin both usable: the drawer can say what the owner earns (03 C.7). */
export function hasUsablePricing(form: ProductForm): boolean {
  return parseInrInput(form.cost) !== null && parseMarginInput(form.margin) !== null;
}

/** An MRP is set and the price goes above it: the MRP field turns red (03 C.7). */
export function mrpExceeded(form: ProductForm, price: number | null): boolean {
  const mrp = parseMrp(form.mrp);
  return mrp !== null && price !== null && price > mrp;
}

/**
 * The first failing rule (03 C.7 [Confirmed] order): "Add a name." · (pricing) "Add today's
 * cost." · "Set the margin." · MRP above price. Then the contract's own copy for an unreadable MRP
 * or a changed, unreadable stock.
 */
export function validateProduct(
  form: ProductForm,
  access: FormAccess,
  price: number | null,
  /** The form the drawer opened with: an untouched stock (even below zero) is not re-checked. */
  initial?: ProductForm,
): string | null {
  if (form.name.trim() === '') return 'Add a name.';
  if (access.canPrice) {
    if (parseInrInput(form.cost) === null) return "Add today's cost.";
    if (parseMarginInput(form.margin) === null) return 'Set the margin.';
  }
  const mrp = parseMrp(form.mrp);
  if (form.mrp.trim() !== '' && mrp === null) return 'Enter a valid MRP.';
  if (access.canPrice && mrp !== null && price !== null && price > mrp) {
    return `Price goes above MRP ${formatInr(mrp)}. Lower the margin.`;
  }
  if (
    access.canStock &&
    form.trackStock &&
    form.stock !== initial?.stock &&
    form.stock.trim() !== '' &&
    parseQtyInput(form.stock, form.unit) === null
  ) {
    return 'Enter the stock on hand.';
  }
  return null;
}

const stockMilli = (form: ProductForm): number => parseQtyInput(form.stock, form.unit) ?? 0;

/** #16 body from a valid form (blank stock = 0 opening stock). */
export function toCreateRequest(form: ProductForm): CreateProductRequest {
  const mrp = parseMrp(form.mrp);
  return {
    name: form.name.trim(),
    nameHi: form.nameHi.trim(),
    categoryId: form.categoryId,
    unit: form.unit,
    costPaise: parseInrInput(form.cost) ?? 0,
    marginPct: parseMarginInput(form.margin) ?? 0,
    ...(mrp === null ? {} : { mrpPaise: mrp }),
    trackStock: form.trackStock,
    ...(form.trackStock ? { onHandMilli: stockMilli(form) } : {}),
    favourite: form.favourite,
    ...(form.photos.length === 0 ? {} : { photos: [...form.photos] }),
  };
}

/**
 * #17 body: only the fields that changed (03 C.7). Cost and margin only with pricing access — the
 * server refuses the whole request for a forbidden field; stock only with `stock:adjust`, only
 * while tracked.
 */
export function toUpdateRequest(
  form: ProductForm,
  base: ProductDto,
  access: FormAccess,
): UpdateProductRequest {
  const initial = formFromProduct(base);
  const body: UpdateProductRequest = {};
  if (form.name.trim() !== base.name) body.name = form.name.trim();
  if (form.nameHi.trim() !== base.nameHi) body.nameHi = form.nameHi.trim();
  if (form.categoryId !== base.categoryId) body.categoryId = form.categoryId;
  if (form.unit !== base.unit) body.unit = form.unit;
  if (access.canPrice) {
    const cost = parseInrInput(form.cost);
    if (form.cost !== initial.cost && cost !== null && cost !== base.costPaise) {
      body.costPaise = cost;
    }
    const margin = parseMarginInput(form.margin);
    if (form.margin !== initial.margin && margin !== null && margin !== base.marginPct) {
      body.marginPct = margin;
    }
  }
  const mrp = parseMrp(form.mrp);
  if (mrp !== base.mrpPaise) body.mrpPaise = mrp;
  if (form.trackStock !== base.trackStock) body.trackStock = form.trackStock;
  if (form.favourite !== base.favourite) body.favourite = form.favourite;
  if (access.canStock && form.trackStock && form.stock !== initial.stock) {
    body.onHandMilli = stockMilli(form);
  }
  // The list replaces the old one (spec 16 §3.3), so it is sent whole, and only when it changed.
  if (!samePhotos(form.photos, base.photos)) body.photos = [...form.photos];
  return body;
}

/** Same photos in the same order. */
export function samePhotos(a: readonly ProductPhoto[], b: readonly ProductPhoto[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => p.fileId === b[i]?.fileId && p.thumbFileId === b[i].thumbFileId)
  );
}

const FIELDS: readonly Exclude<keyof ProductForm, 'photos'>[] = [
  'name',
  'nameHi',
  'categoryId',
  'unit',
  'cost',
  'margin',
  'mrp',
  'trackStock',
  'stock',
  'favourite',
];

export function isFormDirty(form: ProductForm, initial: ProductForm): boolean {
  return (
    FIELDS.some((key) => form[key] !== initial[key]) || !samePhotos(form.photos, initial.photos)
  );
}

/** Photo-card moves (spec 16 §4.5). Each returns a new list; the main photo is always first. */
export const photoMoves = {
  /** Adds at the end, or as the main photo when there is none. */
  add: (photos: readonly ProductPhoto[], photo: ProductPhoto): ProductPhoto[] => [...photos, photo],
  replace: (photos: readonly ProductPhoto[], index: number, photo: ProductPhoto): ProductPhoto[] =>
    photos.map((p, i) => (i === index ? photo : p)),
  remove: (photos: readonly ProductPhoto[], index: number): ProductPhoto[] =>
    photos.filter((_p, i) => i !== index),
  makeMain: (photos: readonly ProductPhoto[], index: number): ProductPhoto[] => {
    const chosen = photos[index];
    return chosen === undefined ? [...photos] : [chosen, ...photos.filter((_p, i) => i !== index)];
  },
};

/**
 * Typing filters: the next text for a field, or null to refuse the keystroke (03 B.9). Money:
 * digits with ≤ 2 decimals (₹, spaces and grouping stripped on paste); margin: whole numbers;
 * quantity: ≤ 3 decimals for kg / gram items, whole numbers otherwise.
 */
export function acceptMoneyText(text: string): string | null {
  const cleaned = text.replace(/[₹,\s]/g, '');
  return /^\d{0,9}(\.\d{0,2})?$/.test(cleaned) ? cleaned : null;
}

export function acceptMarginText(text: string): string | null {
  return /^\d{0,4}$/.test(text) ? text : null;
}

export function acceptQtyText(text: string, unit: ProductUnit): string | null {
  const pattern = unit === 'kg' || unit === 'g' ? /^\d{0,7}(\.\d{0,3})?$/ : /^\d{0,7}$/;
  return pattern.test(text) ? text : null;
}
