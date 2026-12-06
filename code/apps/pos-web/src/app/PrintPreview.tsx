import { lazy, Suspense } from 'react';

/**
 * The on-screen receipt preview of non-production builds (05 §D.5). The MODE check is static, so
 * production builds contain neither this host nor the preview printer.
 */
const Host =
  import.meta.env.MODE !== 'production'
    ? lazy(() =>
        import('@/hardware/printer/screen-preview-printer').then((m) => ({
          default: m.PrintPreviewHost,
        })),
      )
    : null;

export function PrintPreview() {
  if (Host === null) return null;
  return (
    <Suspense fallback={null}>
      <Host />
    </Suspense>
  );
}
