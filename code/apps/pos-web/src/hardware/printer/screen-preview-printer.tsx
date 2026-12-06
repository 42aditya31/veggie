import { ThermalReceipt } from '@vp/receipt';
import { useEffect } from 'react';
import { create } from 'zustand';

import type { PrinterAdapter, PrintJob } from './printer-adapter';
import styles from './ScreenPreviewPrinter.module.css';

/**
 * ScreenPreviewPrinter — **non-production only** (05 §D.5): shows the receipt in a 340 px side
 * sheet for 2 s (or until clicked) instead of printing; used in dev and Playwright. `use-printer`
 * imports it behind a static MODE check, so production builds never contain it.
 */
const usePreview = create<{ job: PrintJob | null }>()(() => ({ job: null }));

export function createScreenPreviewPrinter(): PrinterAdapter {
  return {
    kind: 'screen-preview',
    print: (job) => {
      usePreview.setState({ job });
      return Promise.resolve({ ok: true });
    },
  };
}

export function PrintPreviewHost() {
  const job = usePreview((s) => s.job);
  useEffect(() => {
    if (job === null) return undefined;
    const t = setTimeout(() => {
      usePreview.setState({ job: null });
    }, 2_000);
    return () => {
      clearTimeout(t);
    };
  }, [job]);
  if (job === null) return null;
  return (
    <button
      type="button"
      className={styles.sheet}
      aria-label="Receipt preview"
      data-testid="receipt-preview"
      onClick={() => {
        usePreview.setState({ job: null });
      }}
    >
      <ThermalReceipt model={job.model} paper={job.paper} mode="print" />
    </button>
  );
}
