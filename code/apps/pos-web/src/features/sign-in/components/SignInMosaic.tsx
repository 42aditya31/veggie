import styles from './SignInMosaic.module.css';

type Tone = 'primary' | 'leaf' | 'leaf500' | 'leaf300' | 'leaf100' | 'accent' | 'amber100';
type Shape = 'archDown' | 'archUp' | 'archRight' | 'circle' | 'quarterBl' | 'leafShape';

interface Tile {
  shape: Shape;
  fg: Tone;
  seed?: Tone;
}

/** 3 × 6 grid, row by row; `null` is an empty cell. Rows 1–2 (left two columns) hold the logo,
 *  rows 4–5 stay clear for the counter cards. */
const TILES: readonly (Tile | null)[] = [
  { shape: 'archDown', fg: 'primary' },
  null,
  { shape: 'circle', fg: 'leaf300' },
  null,
  null,
  { shape: 'leafShape', fg: 'leaf500' },
  null,
  null,
  null,
  { shape: 'archUp', fg: 'leaf500' },
  { shape: 'circle', fg: 'accent', seed: 'amber100' },
  { shape: 'quarterBl', fg: 'primary' },
  null,
  null,
  null,
  null,
  null,
  null,
];

/** Decorative produce-shape panel behind the logo and counters. */
export function SignInMosaic() {
  return (
    <div className={styles.mosaic} aria-hidden="true">
      {TILES.map((tile, i) => (
        // The grid never reorders, so the index is a stable key.
        <span key={i} className={styles.tile}>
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
