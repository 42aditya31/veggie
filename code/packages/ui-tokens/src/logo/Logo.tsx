import './logo.css';

import { type CSSProperties, type ReactElement } from 'react';

export type LogoVariant = 'auto' | 'color' | 'reversed' | 'mono';

export interface LogoProps {
  /** Font size in px; every part scales from it. Default 64. */
  size?: number;
  /** auto follows the theme tokens; color is the fixed brand colours; reversed is for dark fills. */
  variant?: LogoVariant;
  /** Show "Fresh Everyday…" under the wordmark. Default true; never shown with the monogram. */
  tagline?: boolean;
  mark?: 'wordmark' | 'monogram';
  /** Play the intro once (letters rise, leaves draw, dots pop). */
  play?: boolean;
  /** Accessible name. Default "Veggie Point". */
  label?: string;
}

/** [V, dark leaf, light leaf, Point/dots, swoosh] — Logo.dc.html colour table, as tokens. */
const PALETTE: Record<LogoVariant, readonly [string, string, string, string, string]> = {
  auto: ['var(--logo-v)', 'var(--logo-ld)', 'var(--logo-ll)', 'var(--accent)', 'var(--accent)'],
  color: ['var(--primary)', 'var(--primary)', 'var(--leaf-500)', 'var(--accent)', 'var(--accent)'],
  reversed: [
    'var(--logo-reversed-v)',
    'var(--logo-reversed-ld)',
    'var(--logo-reversed-ll)',
    'var(--accent)',
    'var(--accent)',
  ],
  mono: [
    'var(--logo-mono)',
    'var(--logo-mono)',
    'var(--logo-mono)',
    'var(--logo-mono)',
    'var(--logo-mono)',
  ],
};

const DEC = 'cubic-bezier(.05,.7,.1,1)';
const BOUNCE = 'cubic-bezier(.34,1.9,.5,1)';
const DARK_LEAF = 'M27 43 C11 41 1 27 2 5 C20 8 31 22 27 43 Z';
const LIGHT_LEAF = 'M29 42 C31 23 42 10 59 4 C59 23 47 38 29 42 Z';
const LETTERS = ['e', 'g', 'g', 'ı', 'e'] as const;

/** The Veggie Point logo, ported from ui-refrence/Logo.dc.html (structure, colours, intro timing). */
export function Logo({
  size = 64,
  variant = 'auto',
  tagline = true,
  mark = 'wordmark',
  play = false,
  label = 'Veggie Point',
}: LogoProps): ReactElement {
  const [cV, cLD, cLL, cP, cSw] = PALETTE[variant];
  const a = (value: string): CSSProperties => (play ? { animation: value } : {});
  const isMono = mark === 'monogram';
  const dash: CSSProperties = play ? { strokeDasharray: 200 } : {};

  const leaves = (
    <svg
      className="vp-logo__leaves"
      viewBox="0 0 60 44"
      style={a(
        isMono
          ? 'vpSway 300ms cubic-bezier(.3,1.25,.5,1) 80ms both'
          : 'vpSway 500ms cubic-bezier(.3,1.25,.5,1) 560ms both',
      )}
    >
      <path
        className="vp-logo__leaf"
        d={DARK_LEAF}
        style={{
          fill: cLD,
          stroke: cLD,
          ...dash,
          ...a(`vpDraw 400ms ${DEC} 120ms both, vpFill 200ms ease 420ms both`),
        }}
      />
      <path
        className="vp-logo__leaf"
        d={LIGHT_LEAF}
        style={{
          fill: cLL,
          stroke: cLL,
          ...dash,
          ...a(`vpDraw 400ms ${DEC} 240ms both, vpFill 200ms ease 540ms both`),
        }}
      />
    </svg>
  );

  return (
    <div className="vp-logo" role="img" aria-label={label} style={{ fontSize: `${size}px` }}>
      {isMono ? (
        <span
          className="vp-logo__mono"
          aria-hidden="true"
          style={{ color: cV, ...a('vpFade 160ms ease both') }}
        >
          V{leaves}
        </span>
      ) : (
        <>
          <div className="vp-logo__word" aria-hidden="true">
            <span
              className="vp-logo__glyph"
              style={{ color: cV, ...a(`vpRise 400ms ${DEC} 300ms both`) }}
            >
              V{leaves}
            </span>
            {LETTERS.map((ch, i) => (
              <span
                // The letters never reorder, so the index is a stable key.
                key={i}
                className="vp-logo__glyph"
                style={{ color: cV, ...a(`vpRise 360ms ${DEC} ${420 + i * 30}ms both`) }}
              >
                {ch}
                {ch === 'ı' && (
                  <span
                    className="vp-logo__dot vp-logo__dot--i"
                    style={{ background: cP, ...a(`vpPop 420ms ${BOUNCE} 1000ms both`) }}
                  />
                )}
              </span>
            ))}
            <span
              className="vp-logo__point"
              style={{ color: cP, ...a(`vpWipe 400ms ${DEC} 700ms both`) }}
            >
              Po
              <span className="vp-logo__point-i">
                ı
                <span
                  className="vp-logo__dot vp-logo__dot--point"
                  style={{ background: cP, ...a(`vpPop 420ms ${BOUNCE} 1060ms both`) }}
                />
              </span>
              nt
              {play && (
                <span
                  className="vp-logo__shine"
                  style={{ animation: 'vpShine 520ms ease 760ms both' }}
                />
              )}
            </span>
            <span className="vp-logo__tm" style={{ color: cV }}>
              ™
            </span>
          </div>
          {tagline && (
            <div
              className="vp-logo__tag"
              aria-hidden="true"
              style={{ color: cV, ...a(`vpWipe 400ms ${DEC} 1050ms both`) }}
            >
              Fresh Everyday…
              <svg className="vp-logo__tag-leaf" viewBox="0 0 24 24">
                <path d="M4 21c0-9 6-16 17-17 0 10-7 17-17 17z" style={{ fill: cLL }} />
              </svg>
              <svg className="vp-logo__swoosh" viewBox="0 0 200 10" preserveAspectRatio="none">
                <path
                  d="M2 7 C 50 2, 140 1, 198 5"
                  style={{
                    fill: 'none',
                    stroke: cSw,
                    strokeWidth: 2.5,
                    strokeLinecap: 'round',
                    ...dash,
                    ...a(`vpDraw 300ms ${DEC} 1300ms both`),
                  }}
                />
              </svg>
            </div>
          )}
        </>
      )}
    </div>
  );
}
