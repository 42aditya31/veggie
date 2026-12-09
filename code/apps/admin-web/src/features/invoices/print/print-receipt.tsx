import { type ReceiptModel, type ReceiptPaper, ThermalReceipt } from '@vp/receipt';
import { renderToStaticMarkup } from 'react-dom/server';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** A custom page as long as the receipt, so a roll printer feeds no A4 page (05 §D.5 step 4). */
function pageRule(paper: ReceiptPaper, heightPx: number): string {
  const heightMm = Math.ceil((heightPx * 25.4) / 96) + 4;
  return `@page { size: ${paper}mm ${String(heightMm)}mm; margin: 0 }`;
}

/**
 * Prints one receipt through the browser (03 C.10 "Reprint"): a hidden iframe holding the page's
 * own stylesheets and `@vp/receipt` markup, `@page` sized to the receipt, then `print()`. Loaded
 * lazily, so the static renderer stays out of the first download.
 */
export async function printReceipt(model: ReceiptModel, paper: ReceiptPaper): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    visibility: 'hidden',
  });
  const body = renderToStaticMarkup(<ThermalReceipt model={model} paper={paper} mode="print" />);
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((n) => n.outerHTML)
    .join('');
  const loaded = new Promise<void>((resolve) => {
    frame.addEventListener(
      'load',
      () => {
        resolve();
      },
      { once: true },
    );
  });
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${window.location.origin}/">${styles}<style>html,body{margin:0;background:white}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`;
  document.body.append(frame);
  try {
    await Promise.race([loaded, sleep(3_000)]);
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    if (win === null || doc === null) return;
    await Promise.race([doc.fonts.ready, sleep(1_000)]);
    const style = doc.createElement('style');
    style.textContent = pageRule(paper, doc.body.scrollHeight);
    doc.head.append(style);
    win.focus();
    win.print();
  } finally {
    setTimeout(() => {
      frame.remove();
    }, 1_000);
  }
}
