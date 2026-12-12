import { type ReactElement } from 'react';

import styles from './LoginMosaic.module.css';

type Tone =
  'primary' | 'leaf' | 'leaf500' | 'leaf300' | 'leaf100' | 'accent' | 'amber100' | 'surface';
type Shape =
  'archDown' | 'archUp' | 'archRight' | 'circle' | 'quarterTl' | 'quarterBl' | 'leafShape';

interface Tile {
  shape: Shape;
  fg: Tone;
  bg?: Tone;
  seed?: Tone;
}

/** 4 × 5 grid, row by row; `null` is an empty cell. The shapes frame the top, right and bottom
 *  edges and leave rows 1–2 (left three columns) open for the logo. */
const TILES: readonly (Tile | null)[] = [
  { shape: 'archDown', fg: 'primary' },
  { shape: 'archDown', fg: 'leaf500' },
  null,
  { shape: 'circle', fg: 'accent', bg: 'primary', seed: 'amber100' },

  null,
  null,
  null,
  { shape: 'leafShape', fg: 'leaf500', bg: 'leaf100' },

  null,
  null,
  null,
  { shape: 'quarterBl', fg: 'primary' },

  { shape: 'circle', fg: 'leaf300', bg: 'primary', seed: 'leaf100' },
  null,
  { shape: 'archUp', fg: 'leaf500' },
  { shape: 'circle', fg: 'leaf500', bg: 'leaf100', seed: 'surface' },

  { shape: 'quarterTl', fg: 'accent' },
  { shape: 'circle', fg: 'leaf', bg: 'leaf300', seed: 'accent' },
  null,
  { shape: 'archRight', fg: 'leaf300' },
];

/** Decorative produce-shape panel on the left of the sign-in page. */
export function LoginMosaic(): ReactElement {
  return (
    <div className={styles.mosaic} aria-hidden="true">
      {TILES.map((tile, i) => (
        // The grid never reorders, so the index is a stable key.
        <span key={i} className={[styles.tile, tile?.bg ? styles[tile.bg] : ''].join(' ')}>
          {tile !== null && (
            <>
              <span className={[styles.shape, styles[tile.shape], styles[tile.fg]].join(' ')} />
              {tile.seed !== undefined && (
                <span className={[styles.seed, styles[tile.seed]].join(' ')} />
              )}
            </>
          )}
        </span>
      ))}
    </div>
  );
}
