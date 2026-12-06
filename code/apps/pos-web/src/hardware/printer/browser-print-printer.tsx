import { ThermalReceipt } from '@vp/receipt';
import { renderToStaticMarkup } from 'react-dom/server';

import { pageRule } from './page-size';
import type { PrinterAdapter, PrintJob, PrintResult } from './printer-adapter';

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

let frame: HTMLIFrameElement | null = null;

function hiddenFrame(): HTMLIFrameElement {
  if (frame?.isConnected === true) return frame;
  frame = document.createElement('iframe');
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
  document.body.append(frame);
  return frame;
}

/** The receipt as a complete document with the page's own stylesheets (fonts, receipt CSS). */
function receiptDocument(job: PrintJob): string {
  const body = renderToStaticMarkup(
    <ThermalReceipt model={job.model} paper={job.paper} mode="print" />,
  );
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((n) => n.outerHTML)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><base href="${window.location.origin}/">${styles}<style>html,body{margin:0;background:white}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${body}</body></html>`;
}

async function load(f: HTMLIFrameElement, html: string): Promise<void> {
  const loaded = new Promise<void>((resolve) => {
    f.addEventListener(
      'load',
      () => {
        resolve();
      },
      { once: true },
    );
  });
  f.srcdoc = html;
  await Promise.race([loaded, sleep(3_000)]);
}

async function printJob(job: PrintJob): Promise<PrintResult> {
  const f = hiddenFrame();
  await load(f, receiptDocument(job));
  const win = f.contentWindow;
  const doc = f.contentDocument;
  if (win === null || doc === null) return { ok: false, reason: 'error', detail: 'no print frame' };
  // Fonts and the logo, at most 1 s (05 §D.5 step 3).
  await Promise.race([doc.fonts.ready, sleep(1_000)]);
  const style = doc.createElement('style');
  style.textContent = pageRule(job.paper, doc.body.scrollHeight);
  doc.head.append(style);
  return new Promise<PrintResult>((resolve) => {
    const timeout = setTimeout(() => {
      resolve({ ok: false, reason: 'error', detail: 'print timed out' });
    }, 30_000);
    const done = () => {
      clearTimeout(timeout);
      resolve({ ok: true });
    };
    win.addEventListener('afterprint', done, { once: true });
    try {
      // With --kiosk-printing the job goes silently to the default printer; print() returns
      // after spooling. Without it, the dialog closes before print() returns.
      win.focus();
      win.print();
      done();
    } catch (error) {
      clearTimeout(timeout);
      resolve({
        ok: false,
        reason: 'error',
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

/** Browser printing through the OS thermal driver (05 §D.5, ADR-009). Loaded lazily. */
export function createBrowserPrintPrinter(): PrinterAdapter {
  return { kind: 'browser-print', print: printJob };
}
