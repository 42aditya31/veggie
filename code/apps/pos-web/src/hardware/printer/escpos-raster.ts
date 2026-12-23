import type { RasterLine } from './escpos';

const FONT_PX = 24;
const MIN_FONT_PX = 14;
const LINE_DOTS = 32;
/** Windows ships Nirmala UI for Devanagari; the rest are fallbacks. */
const FAMILY = '"Nirmala UI", "Noto Sans Devanagari", "Mangal", sans-serif';

/**
 * One line of text as an ESC/POS `GS v 0` raster image (1 bit, black on white), drawn with the
 * browser's own fonts, so Hindi names print on a printer whose code page has no Devanagari.
 * Returns null where there is no canvas (tests), and the caller prints the ASCII part instead.
 */
export const rasterLine: RasterLine = (text, { widthDots, bold }) => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = LINE_DOTS;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    return null;
  }
  if (ctx === null) return null;
  let px = FONT_PX;
  const font = () => `${bold ? '700' : '500'} ${String(px)}px ${FAMILY}`;
  ctx.font = font();
  while (px > MIN_FONT_PX && ctx.measureText(text).width > widthDots) {
    px -= 1;
    ctx.font = font();
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, widthDots, LINE_DOTS);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, LINE_DOTS / 2);

  const { data } = ctx.getImageData(0, 0, widthDots, LINE_DOTS);
  const bytesPerRow = widthDots / 8;
  const out = new Uint8Array(8 + bytesPerRow * LINE_DOTS);
  // GS v 0 m xL xH yL yH
  out.set([
    0x1d,
    0x76,
    0x30,
    0,
    bytesPerRow & 0xff,
    bytesPerRow >> 8,
    LINE_DOTS & 0xff,
    LINE_DOTS >> 8,
  ]);
  for (let y = 0; y < LINE_DOTS; y += 1) {
    for (let x = 0; x < widthDots; x += 1) {
      const i = (y * widthDots + x) * 4;
      const luma =
        (data[i] ?? 255) * 0.3 + (data[i + 1] ?? 255) * 0.59 + (data[i + 2] ?? 255) * 0.11;
      if (luma < 140) {
        const at = 8 + y * bytesPerRow + (x >> 3);
        out[at] = (out[at] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }
  return out;
};
