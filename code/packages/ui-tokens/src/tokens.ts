/**
 * The tokens.css colour values as TypeScript constants, for charts and canvas drawing, where CSS
 * variables cannot be read (07 §4). Keep this in sync with tokens.css; the unit test fails on drift.
 */
export const colors = {
  bg: '#f7f8f6',
  surface: '#ffffff',
  surface2: '#f1f4f1',
  surface3: '#e8ede9',
  hairline: '#e6ebe7',
  lineStrong: '#d3dbd5',
  ink: '#111814',
  ink2: '#3b4741',
  ink3: '#66726b',
  ink4: '#8e9892',
  primary: '#0f3d30',
  primaryHover: '#145040',
  primaryPress: '#0b3127',
  onPrimary: '#ffffff',
  link: '#1e6449',
  accent: '#f2b600',
  accentPress: '#d49b00',
  leaf: '#2e7a55',
  leaf500: '#3a9468',
  leaf300: '#8cc9a6',
  leaf100: '#e3f1e8',
  leaf50: '#f1f8f3',
  amber100: '#fff1c2',
  amber50: '#fff9e6',
  amberText: '#8a6400',
  success: '#1f6b47',
  successBg: '#e3f1e8',
  danger: '#c53030',
  dangerBg: '#fdecec',
  info: '#2459c7',
  infoBg: '#eaf1fd',
  offline: '#3b4741',
  offlineBg: '#e8ede9',
  toast: '#111814',
  onToast: '#ffffff',
  tonalInk: '#0f3d30',
  flash: '#fff1c2',
  logoV: '#0f3d30',
  logoLd: '#0f3d30',
  logoLl: '#3a9468',
  logoReversedV: '#ffffff',
  logoReversedLd: '#8cc9a6',
  logoReversedLl: '#cde8d7',
  logoMono: '#000000',
  focusRing: '#3a9468',
  // One-off colours of the POS design, named so CSS stays tokens-only (07 §4, 05 Appendix Z-6).
  editChanged: '#fffdf5',
  emptyIcon: '#c2ccc6',
  onPrimaryMuted: '#cde8d7',
} as const;

export type ColorToken = keyof typeof colors;

/** Chart palette (03 C.1). SVG charts read these; CSS never does. */
export const chart = {
  forest: '#0F3D30',
  amber: '#F2B600',
  leaf: '#3A9468',
  sky: '#5B8DEF',
  clay: '#D9825B',
  plum: '#8E6CC4',
  muted: '#C2CCC6',
  cash: '#2E7A55',
  upi: '#5B8DEF',
  upiDot: '#2459C7',
  udhaar: '#F2B600',
  categoryFallback: '#66726B',
} as const;

/** `--z-*` (03 C.1). Wizard 70 is not built. */
export const zIndex = {
  sticky: '5',
  dropdown: '30',
  drawerScrim: '40',
  drawer: '41',
  modalScrim: '50',
  modal: '51',
  toast: '60',
  lightbox: '80',
  login: '90',
} as const;

/** `--dur-*` (03 C.1). `slow` is the 600 ms chart bar grow. */
export const durations = {
  instant: '80ms',
  fast: '150ms',
  base: '220ms',
  medium: '280ms',
  slow: '600ms',
} as const;

/** `--ease-*` (03 C.1). */
export const easings = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  decelerate: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
  accelerate: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
} as const;

/** `--r-*` (03 C.1). */
export const radii = {
  pill: '999px',
  xl: '24px',
  lg: '20px',
  md: '14px',
  sm: '10px',
  xs: '6px',
} as const;

/** `--space-1…10`, the 4-pt scale (03 C.1). */
export const space = {
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '20px',
  6: '24px',
  7: '32px',
  8: '40px',
  9: '48px',
  10: '64px',
} as const;

/** `--shadow-*` (03 C.1). Cards are flat; only floating layers cast a shadow. */
export const shadows = {
  float: '0 8px 24px rgba(15, 61, 48, 0.1), 0 2px 6px rgba(15, 61, 48, 0.06)',
  dialog: '0 8px 24px rgba(15, 61, 48, 0.12)',
  drawer: '0 8px 24px rgba(15, 61, 48, 0.1)',
  toast: '0 8px 24px rgba(15, 61, 48, 0.18)',
  login: '0 8px 24px rgba(15, 61, 48, 0.08)',
  cta: '0 6px 16px rgba(15, 61, 48, 0.22)',
} as const;

/** Admin control heights 32/40/44/48/52 (07 §4). */
export const controlHeights = {
  32: '32px',
  40: '40px',
  44: '44px',
  48: '48px',
  52: '52px',
} as const;

/** POS control heights under [data-density="pos"]: 56/64/72/96 for touch flows (05 §C.0). */
export const posControlHeights = {
  56: '56px',
  64: '64px',
  72: '72px',
  96: '96px',
} as const;
