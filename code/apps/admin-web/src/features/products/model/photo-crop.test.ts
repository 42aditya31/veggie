import { describe, expect, it } from 'vitest';

import {
  clampCrop,
  cssTransform,
  drawPlan,
  MAX_ZOOM,
  minZoom,
  moveBy,
  rotate,
  scaleOf,
  SLIDER_STEPS,
  sliderOf,
  smallSide,
  STAGE,
  startCrop,
  turnedSize,
  zoomBy,
  zoomFromSlider,
  zoomTo,
} from './photo-crop';

/** A landscape phone photo, 4:3. */
const landscape = startCrop(1600, 1200);

describe('product photo crop (spec 16 §4)', () => {
  it('starts centred, upright, with the short side filling the square', () => {
    expect(landscape).toMatchObject({ rotation: 0, zoom: 1, x: 0, y: 0 });
    expect(scaleOf(landscape) * 1200).toBeCloseTo(STAGE);
  });

  it('never leaves a gap at an edge while the photo is bigger than the square', () => {
    // 1600 px at the cover scale is 581 px wide: it can move 72.6 px each way, not more.
    const far = moveBy(landscape, 500, 500);
    expect(far.x).toBeCloseTo((1600 * scaleOf(landscape) - STAGE) / 2);
    expect(far.y).toBe(0);
    expect(moveBy(landscape, -500, 0).x).toBeCloseTo(-far.x);
  });

  it('zooms out until the whole photo fits, and in up to 3×', () => {
    expect(minZoom(landscape)).toBeCloseTo(0.75);
    expect(zoomTo(landscape, 0.1).zoom).toBeCloseTo(0.75);
    expect(zoomTo(landscape, 99).zoom).toBe(MAX_ZOOM);
    expect(zoomBy(landscape, 2).zoom).toBe(2);
  });

  it('lets a zoomed-out photo move inside the square only', () => {
    const fitted = zoomTo(landscape, minZoom(landscape));
    // The whole width fits exactly; the height leaves 109 px of off-white.
    expect(moveBy(fitted, 300, 0).x).toBeCloseTo(0);
    expect(moveBy(fitted, 0, 300).y).toBeCloseTo((STAGE - 1200 * scaleOf(fitted)) / 2);
  });

  it('turns a quarter at a time, back to the centre, swapping width and height', () => {
    const moved = moveBy(zoomBy(landscape, 2), 40, 40);
    const turned = rotate(moved);
    expect(turned).toMatchObject({ rotation: 90, x: 0, y: 0, zoom: 2 });
    expect(turnedSize(turned)).toEqual([1200, 1600]);
    expect(rotate(rotate(rotate(turned))).rotation).toBe(0);
  });

  it('moves the slider on a log scale, both ways', () => {
    expect(sliderOf(zoomTo(landscape, minZoom(landscape)))).toBe(0);
    expect(sliderOf(zoomTo(landscape, MAX_ZOOM))).toBe(SLIDER_STEPS);
    for (const value of [0, 250, 500, 1000]) {
      expect(sliderOf(zoomFromSlider(landscape, value))).toBe(value);
    }
  });

  it('draws the 1 024 px output exactly as the stage shows it', () => {
    const crop = moveBy(zoomBy(landscape, 1.5), 30, 0);
    const plan = drawPlan(crop, 1024);
    const k = 1024 / STAGE;
    expect(plan.dx).toBeCloseTo(512 + crop.x * k);
    expect(plan.dy).toBeCloseTo(512);
    expect(plan.scale).toBeCloseTo(scaleOf(crop) * k);
    expect(drawPlan(rotate(crop), 1024).radians).toBeCloseTo(Math.PI / 2);
    expect(cssTransform(crop)).toBe(
      `translate(-50%, -50%) translate(${String(crop.x)}px, 0px) rotate(0deg) scale(${String(scaleOf(crop))})`,
    );
  });

  it('warns only about photos whose short side is under 600 px', () => {
    expect(smallSide(startCrop(640, 480))).toBe(480);
    expect(smallSide(startCrop(1600, 1200))).toBeNull();
    expect(smallSide(startCrop(600, 600))).toBeNull();
  });

  it('keeps an already valid crop as it is', () => {
    const crop = moveBy(zoomBy(landscape, 2), 10, -10);
    expect(clampCrop(crop)).toEqual(crop);
  });
});
