import { type ReactElement } from 'react';

import { extraPaths } from './extra-paths';
import { paths as designPaths } from './paths';

/** The design's icons, then the few a spec added (`extra-paths.ts`). */
const paths = { ...designPaths, ...extraPaths };

export type IconName = keyof typeof paths;

/** Every icon: the design's, in design order, then the spec additions. */
export const iconNames = Object.keys(paths) as readonly IconName[];

export interface IconProps {
  name: IconName;
  /** Accessible name. Without it the icon is decorative and hidden from assistive tech. */
  title?: string | undefined;
  className?: string | undefined;
}

/**
 * The design's stroke icon (03 C.1): 24×24 viewBox, 1.75 stroke, sized by the parent's font size.
 * The markup comes only from the `paths` constants, never from input.
 */
export function Icon({ name, title, className }: IconProps): ReactElement {
  const a11y = title === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': title };
  return (
    <svg
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      className={className}
      {...a11y}
      dangerouslySetInnerHTML={{ __html: paths[name] }}
    />
  );
}
