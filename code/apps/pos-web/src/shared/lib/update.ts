/**
 * Applying a new bundle (05 §B.14). `app/pwa.ts` installs the service worker's update function;
 * until then (tests, dev without a worker) a plain reload does the job.
 */
let apply: (() => void) | null = null;

export function setUpdateApplier(next: (() => void) | null): void {
  apply = next;
}

export function applyUpdate(): void {
  if (apply === null) window.location.reload();
  else apply();
}
