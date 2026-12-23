/**
 * The product photo crop (spec 16 §4): a square stage the photo is moved, zoomed and turned in.
 * Pure maths in stage pixels, so the popup and the output canvas agree, and tests need no browser.
 */

/** The square the photo is framed in, in CSS pixels (the 480 px popup minus its padding). */
export const STAGE = 436;
/** Sizes of the two JPEGs the browser uploads (spec 16 §3.3). */
export const PHOTO_SIZE = 1_024;
export const THUMB_SIZE = 256;
export const PHOTO_QUALITY = 0.82;
export const THUMB_QUALITY = 0.8;
/** What fills the square where the photo does not reach (zoomed out): the app's off-white. */
export const FILL = '#F7F8F6';
/** Furthest zoom in, as a multiple of "cover" (the photo just fills the square). */
export const MAX_ZOOM = 3;
/** A photo whose short side is below this gets the "may look soft" note. */
export const SMALL_SIDE = 600;
/** Zoom slider steps. */
export const SLIDER_STEPS = 1_000;

export interface Crop {
  /** The photo's own size, in pixels. */
  width: number;
  height: number;
  /** Clockwise quarter turns, 0 | 90 | 180 | 270. */
  rotation: number;
  /** 1 = cover; below 1 the whole photo shows with off-white around it. */
  zoom: number;
  /** Offset of the photo's centre from the stage centre, in stage pixels. */
  x: number;
  y: number;
}

/** Width and height as seen after the turn. */
export function turnedSize(crop: Crop): [number, number] {
  return crop.rotation % 180 === 0 ? [crop.width, crop.height] : [crop.height, crop.width];
}

/** Scale that makes the short side fill the stage. */
const coverScale = (crop: Crop): number => {
  const [w, h] = turnedSize(crop);
  return STAGE / Math.min(w, h);
};

/** Stage pixels per photo pixel. */
export const scaleOf = (crop: Crop): number => coverScale(crop) * crop.zoom;

/** Furthest zoom out: the whole photo fits inside the square. */
export function minZoom(crop: Pick<Crop, 'width' | 'height'>): number {
  return Math.min(crop.width, crop.height) / Math.max(crop.width, crop.height);
}

/**
 * Keeps the photo where it makes sense: bigger than the stage, it may not leave a gap at an edge;
 * smaller, it may move but not out of the stage.
 */
export function clampCrop(crop: Crop): Crop {
  const [w, h] = turnedSize(crop);
  const scale = scaleOf(crop);
  const limitX = Math.abs(w * scale - STAGE) / 2;
  const limitY = Math.abs(h * scale - STAGE) / 2;
  return {
    ...crop,
    x: Math.max(-limitX, Math.min(limitX, crop.x)),
    y: Math.max(-limitY, Math.min(limitY, crop.y)),
  };
}

/** A new photo: centred, upright, filling the square. */
export function startCrop(width: number, height: number): Crop {
  return { width, height, rotation: 0, zoom: 1, x: 0, y: 0 };
}

export function moveBy(crop: Crop, dx: number, dy: number): Crop {
  return clampCrop({ ...crop, x: crop.x + dx, y: crop.y + dy });
}

export function zoomTo(crop: Crop, zoom: number): Crop {
  return clampCrop({ ...crop, zoom: Math.max(minZoom(crop), Math.min(MAX_ZOOM, zoom)) });
}

export const zoomBy = (crop: Crop, factor: number): Crop => zoomTo(crop, crop.zoom * factor);

/** A quarter turn clockwise; the photo goes back to the centre. */
export function rotate(crop: Crop): Crop {
  return clampCrop({ ...crop, rotation: (crop.rotation + 90) % 360, x: 0, y: 0 });
}

/** The slider moves on a log scale, so each step feels the same at every zoom. */
export function sliderOf(crop: Crop): number {
  const low = Math.log(minZoom(crop));
  const span = Math.log(MAX_ZOOM) - low;
  return Math.round(((Math.log(crop.zoom) - low) / span) * SLIDER_STEPS);
}

export function zoomFromSlider(crop: Crop, value: number): Crop {
  const low = Math.log(minZoom(crop));
  const span = Math.log(MAX_ZOOM) - low;
  return zoomTo(crop, Math.exp(low + (value / SLIDER_STEPS) * span));
}

/** CSS transform of the photo inside the stage (it is placed at the stage centre). */
export function cssTransform(crop: Crop): string {
  return (
    `translate(-50%, -50%) translate(${String(crop.x)}px, ${String(crop.y)}px) ` +
    `rotate(${String(crop.rotation)}deg) scale(${String(scaleOf(crop))})`
  );
}

/** Canvas steps that draw the crop into a `size` square: translate, rotate, scale. */
export function drawPlan(
  crop: Crop,
  size: number,
): { dx: number; dy: number; radians: number; scale: number } {
  const k = size / STAGE;
  return {
    dx: size / 2 + crop.x * k,
    dy: size / 2 + crop.y * k,
    radians: (crop.rotation * Math.PI) / 180,
    scale: scaleOf(crop) * k,
  };
}

/** The short side when it is small enough to warn about, else null. */
export function smallSide(crop: Pick<Crop, 'width' | 'height'>): number | null {
  const side = Math.min(crop.width, crop.height);
  return side < SMALL_SIDE ? side : null;
}
