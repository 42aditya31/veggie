// jsdom has no matchMedia. setup.ts installs this stub; tests pick reduced motion per case.

let reduced = false;

/** Answers `(prefers-reduced-motion: reduce)` for the matchMedia stub in setup.ts. */
export function setReducedMotion(value: boolean): void {
  reduced = value;
}

export function matchMediaStub(
  query: string,
): Pick<
  MediaQueryList,
  'matches' | 'media' | 'onchange' | 'addEventListener' | 'removeEventListener' | 'dispatchEvent'
> {
  const matches = query.includes('prefers-reduced-motion') ? reduced : false;
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  };
}
