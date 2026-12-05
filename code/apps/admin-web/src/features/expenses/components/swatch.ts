import { chart } from '@vp/ui-tokens';

/** A category colour from the API, or the fallback when it is not a usable hex colour. */
export function swatchColor(color: string | undefined): string {
  return color !== undefined && /^#[0-9a-f]{6}$/i.test(color) ? color : chart.categoryFallback;
}
