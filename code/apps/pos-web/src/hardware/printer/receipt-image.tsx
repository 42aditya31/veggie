import { renderToStaticMarkup } from 'react-dom/server';

import { PrintedReceipt } from './PrintedReceipt';
import type { PrintJob } from './printer-adapter';

/** Receipt CSS width (ThermalReceipt .paper80 / .paper58) → printer dots (203 dpi heads). */
const CSS_WIDTH = { '80': 302, '58': 219 } as const;
const DOTS = { '80': 576, '58': 384 } as const;

export interface ReceiptBitmap {
  width: number;
  height: number;
  /** 1 bit per dot, rows of width/8 bytes, MSB first, 1 = black. */
  bits: Uint8Array;
}

const fontData = new Map<string, Promise<string>>();

async function dataUrl(url: string): Promise<string> {
  let p = fontData.get(url);
  if (p === undefined) {
    p = fetch(url)
      .then((r) => r.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => {
              resolve(typeof fr.result === 'string' ? fr.result : '');
            };
            fr.onerror = () => {
              reject(new Error('font read failed'));
            };
            fr.readAsDataURL(blob);
          }),
      );
    fontData.set(url, p);
  }
  return p;
}

/**
 * The page's own CSS with its fonts inlined: an SVG image may not load anything, so the
 * receipt's fonts (JetBrains Mono, Plus Jakarta Sans, Noto Sans Devanagari…) travel as data URLs.
 */
async function pageCss(): Promise<string> {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    const base = sheet.href ?? window.location.href;
    for (const rule of Array.from(rules)) {
      let text = rule.cssText;
      if (rule instanceof CSSFontFaceRule) {
        const urls = [...text.matchAll(/url\(["']?([^"')]+)["']?\)/g)];
        for (const m of urls) {
          const raw = m[1] ?? '';
          if (raw.startsWith('data:')) continue;
          const inlined = await dataUrl(new URL(raw, base).href).catch(() => null);
          if (inlined !== null) text = text.replace(m[0], `url("${inlined}")`);
        }
      }
      parts.push(text);
    }
  }
  return parts.join('\n');
}

const xmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The bill drawn by the browser exactly as on screen, on a white canvas `DOTS` wide. */
export async function renderReceiptCanvas(job: PrintJob): Promise<HTMLCanvasElement> {
  const cssWidth = CSS_WIDTH[job.paper];
  const dots = DOTS[job.paper];
  // Inside the XHTML of a foreignObject an <svg> needs its namespace, or the logo's leaves vanish.
  const html = renderToStaticMarkup(<PrintedReceipt model={job.model} paper={job.paper} />).replace(
    /<svg(?![^>]*xmlns=)/g,
    '<svg xmlns="http://www.w3.org/2000/svg"',
  );

  // Measure with the real CSS.
  const probe = document.createElement('div');
  Object.assign(probe.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: `${String(cssWidth)}px`,
  });
  probe.innerHTML = html;
  document.body.append(probe);
  await document.fonts.ready;
  const cssHeight = Math.ceil(probe.scrollHeight);
  probe.remove();

  const css = await pageCss();
  const height = Math.ceil((cssHeight * dots) / cssWidth);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(dots)}" height="${String(height)}" viewBox="0 0 ${String(cssWidth)} ${String(cssHeight)}">` +
    `<foreignObject x="0" y="0" width="${String(cssWidth)}" height="${String(cssHeight)}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${String(cssWidth)}px;background:#fff">` +
    `<style>${xmlText(css)}</style>${html}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();

  const canvas = document.createElement('canvas');
  canvas.width = dots;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx === null) throw new Error('no canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, dots, height);
  ctx.drawImage(img, 0, 0, dots, height);
  return canvas;
}

/** 4×4 ordered dither: greys (the watermark) become a dot pattern, text stays solid. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function toBitmap(rgba: Uint8ClampedArray, width: number, height: number): ReceiptBitmap {
  const rowBytes = width / 8;
  const bits = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const luma =
        (rgba[i] ?? 255) * 0.299 + (rgba[i + 1] ?? 255) * 0.587 + (rgba[i + 2] ?? 255) * 0.114;
      const threshold = (((BAYER[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16) * 255;
      const black = luma < 110 || (luma < 245 && luma < threshold);
      if (black) {
        const at = y * rowBytes + (x >> 3);
        bits[at] = (bits[at] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }
  return { width, height, bits };
}

/** The bill as printer dots, or null when the browser cannot draw it (then text mode prints). */
export async function receiptBitmap(job: PrintJob): Promise<ReceiptBitmap | null> {
  try {
    const canvas = await renderReceiptCanvas(job);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx === null) return null;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return toBitmap(data, canvas.width, canvas.height);
  } catch {
    return null;
  }
}
