import { type ReceiptModel, type ReceiptPaper, receiptRows, receiptTitle } from '@vp/receipt';

/**
 * The receipt as ESC/POS bytes for a serial (Bluetooth) thermal printer. Same rows and order as
 * `ThermalReceipt` (05 §D.7.2), in the printer's own font: 48 columns on 80 mm, 32 on 58 mm.
 * Text the printer's code page cannot print (Hindi names) goes through `raster` as a picture.
 */

/** Renders one line of text as a `GS v 0` raster command, or null when it cannot (no canvas). */
export type RasterLine = (
  text: string,
  opts: { widthDots: number; bold: boolean },
) => Uint8Array | null;

export const COLUMNS: Record<ReceiptPaper, number> = { '80': 48, '58': 32 };
export const WIDTH_DOTS: Record<ReceiptPaper, number> = { '80': 576, '58': 384 };

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
export const CMD = {
  init: [ESC, 0x40],
  left: [ESC, 0x61, 0],
  center: [ESC, 0x61, 1],
  boldOn: [ESC, 0x45, 1],
  boldOff: [ESC, 0x45, 0],
  /** GS ! n: 0x00 normal, 0x01 double height, 0x11 double width and height. */
  size: (n: number) => [GS, 0x21, n],
  feed: (lines: number) => [ESC, 0x64, lines],
  /** Feed to the cutter and cut (partial). */
  cut: [GS, 0x56, 0x42, 0x00],
} as const;

const SUBSTITUTES: readonly (readonly [RegExp, string])[] = [
  [/₹/g, 'Rs.'],
  [/[−–—]/g, '-'],
  [/·/g, '-'],
  [/…/g, '...'],
  [/[‘’]/g, "'"],
  [/[“”]/g, '"'],
  [/×/g, 'x'],
];

function substitute(text: string): string {
  let t = text;
  for (const [re, by] of SUBSTITUTES) t = t.replace(re, by);
  return t;
}

const NON_ASCII = /[^\x20-\x7E]/g;

/** Printable ASCII only: ₹ → "Rs.", "·" → "-"; anything else the code page lacks is dropped. */
export function toAscii(text: string): string {
  return substitute(text)
    .replace(NON_ASCII, '')
    .replace(/\(\s*\)/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** True when `toAscii` would lose letters (Devanagari and other scripts). */
export const needsRaster = (text: string): boolean => /[^\x20-\x7E]/.test(substitute(text));

/** Word wrap to `width` columns; a word longer than a line is cut. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (word === '') continue;
    let w = word;
    while (w.length > width) {
      if (line !== '') {
        out.push(line);
        line = '';
      }
      out.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (line === '') line = w;
    else if (line.length + 1 + w.length <= width) line = `${line} ${w}`;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line !== '') out.push(line);
  return out.length === 0 ? [''] : out;
}

/** "left ........ right" in `width` columns; the left side wraps when both do not fit. */
export function columns(left: string, right: string, width: number): string[] {
  const l = toAscii(left);
  const r = toAscii(right);
  if (l.length + 1 + r.length <= width) return [l + ' '.repeat(width - l.length - r.length) + r];
  const lines = wrap(l, width);
  const last = lines.at(-1) ?? '';
  if (last.length + 1 + r.length <= width) {
    lines[lines.length - 1] = last + ' '.repeat(width - last.length - r.length) + r;
    return lines;
  }
  return [...lines, r.padStart(width)];
}

export function encodeReceipt(
  m: ReceiptModel,
  paper: ReceiptPaper,
  raster?: RasterLine,
): Uint8Array {
  const cols = COLUMNS[paper];
  const rows = receiptRows(m);
  const out: number[] = [];
  const cmd = (bytes: readonly number[]) => {
    out.push(...bytes);
  };
  const text = (s: string) => {
    for (const ch of s) out.push(ch.charCodeAt(0));
    out.push(LF);
  };
  /** Text in the current alignment; wrapped; a picture when the code page cannot print it. */
  const say = (s: string, opts: { bold?: boolean; width?: number } = {}) => {
    if (raster !== undefined && needsRaster(s)) {
      const img = raster(s, { widthDots: WIDTH_DOTS[paper], bold: opts.bold === true });
      if (img !== null) {
        out.push(...img);
        return;
      }
    }
    for (const line of wrap(toAscii(s), opts.width ?? cols)) text(line);
  };
  const pair = (left: string, right: string) => {
    for (const line of columns(left, right, cols)) text(line);
  };
  const rule = (ch = '-') => {
    text(ch.repeat(cols));
  };

  cmd(CMD.init);
  // Header, centred (ThermalReceipt .head).
  cmd(CMD.center);
  cmd(CMD.boldOn);
  cmd(CMD.size(0x11));
  say(m.shop.name, { bold: true, width: Math.floor(cols / 2) });
  cmd(CMD.size(0));
  cmd(CMD.boldOff);
  say(rows.branch);
  for (const line of m.shop.addressLines) say(line);
  say(rows.contact);
  if (m.gstMode === 'regular' && m.shop.gstin !== null) say(`GSTIN ${m.shop.gstin}`);
  cmd(CMD.boldOn);
  say(receiptTitle(m.gstMode));
  if (m.mark === 'DUPLICATE') say('DUPLICATE');
  cmd(CMD.boldOff);
  cmd(CMD.left);
  rule();
  if (m.billNo !== '') say(m.billNo);
  if (rows.cashier !== null) say(rows.cashier);
  if (rows.revision !== null) {
    cmd(CMD.boldOn);
    say(rows.revision);
    cmd(CMD.boldOff);
  }
  pair(rows.issuedAt, rows.customer);
  rule();
  if (m.testBill === true) {
    cmd(CMD.center);
    cmd(CMD.boldOn);
    cmd(CMD.size(0x11));
    say('TEST BILL', { width: Math.floor(cols / 2) });
    cmd(CMD.size(0));
    cmd(CMD.boldOff);
    cmd(CMD.left);
  } else {
    for (const l of rows.lines) {
      say(l.name);
      pair(`  ${l.left}`, l.right);
    }
  }
  rule();
  pair(rows.items.left, rows.items.right);
  if (rows.delivery !== null) pair('Delivery', rows.delivery);
  if (rows.totalQty !== null) pair('Total Quantity', rows.totalQty);
  cmd(CMD.boldOn);
  cmd(CMD.size(0x01));
  pair('TOTAL', rows.total);
  cmd(CMD.size(0));
  cmd(CMD.boldOff);
  if (rows.paid !== null) say(rows.paid);
  rule('=');
  if (m.shop.upiId !== null) {
    cmd(CMD.center);
    say(m.shop.upiId);
    cmd(CMD.left);
  }
  cmd(CMD.feed(4));
  cmd(CMD.cut);
  return Uint8Array.from(out);
}

/** Rows per `GS v 0` command: small bands keep within every printer's image buffer. */
const BAND_ROWS = 64;

/** A whole bill drawn as an image (receipt-image.tsx): init, the image in bands, feed and cut. */
export function encodeBitmap(bitmap: {
  width: number;
  height: number;
  bits: Uint8Array;
}): Uint8Array {
  const rowBytes = bitmap.width / 8;
  const out: number[] = [...CMD.init, ...CMD.center];
  for (let y = 0; y < bitmap.height; y += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, bitmap.height - y);
    out.push(GS, 0x76, 0x30, 0, rowBytes & 0xff, rowBytes >> 8, rows & 0xff, rows >> 8);
    for (const b of bitmap.bits.subarray(y * rowBytes, (y + rows) * rowBytes)) out.push(b);
  }
  out.push(...CMD.left, ...CMD.feed(4), ...CMD.cut);
  return Uint8Array.from(out);
}
