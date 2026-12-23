// Icons the v3 design file does not define, added by a spec (kept apart from the generated
// paths.ts, which a script rewrites). Same rules: 24×24 viewBox, stroke-only, Lucide-style.

export const extraPaths = {
  /** Spec 16 §4: the product photo popup's drop zone. */
  image:
    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  /** Spec 16 §4: turn the photo 90° clockwise. */
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
} as const;
