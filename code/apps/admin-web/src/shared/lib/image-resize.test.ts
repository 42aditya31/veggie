import { describe, expect, it } from 'vitest';

import { fitWithin, isImage } from './image-resize';

describe('image resize sizing (03 C.14 readPhoto)', () => {
  it('scales the longest side to at most 1 100 px, never up', () => {
    expect(fitWithin(4000, 3000, 1100)).toEqual({ width: 1100, height: 825 });
    expect(fitWithin(1000, 3000, 1100)).toEqual({ width: 367, height: 1100 });
    expect(fitWithin(800, 600, 1100)).toEqual({ width: 800, height: 600 });
  });

  it('accepts only images', () => {
    expect(isImage(new File([''], 'a.jpg', { type: 'image/jpeg' }))).toBe(true);
    expect(isImage(new File([''], 'a.pdf', { type: 'application/pdf' }))).toBe(false);
  });
});
