import {
  type Crop,
  drawPlan,
  FILL,
  PHOTO_QUALITY,
  PHOTO_SIZE,
  THUMB_QUALITY,
  THUMB_SIZE,
} from './photo-crop';

/**
 * Browser-only half of the product photo crop (spec 16 §4): reading the picked file and drawing
 * the two JPEGs. Canvas-based, so tests replace this module.
 */

/** Longest side kept in memory: enough for a sharp 1 024 px crop at 3× zoom, without 48 MP. */
const MAX_SOURCE_SIDE = 3_072;

export interface LoadedPhoto {
  source: ImageBitmap;
  width: number;
  height: number;
}

/** A picked, dropped or pasted file is a photo the browser can read: JPG, PNG, WebP… */
export const isPhotoFile = (file: Blob): boolean => file.type.startsWith('image/');

/** Decodes the photo the right way up (EXIF orientation), shrunk when it is very large. */
export async function loadPhoto(file: Blob): Promise<LoadedPhoto> {
  const decoded = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const longest = Math.max(decoded.width, decoded.height);
  if (longest <= MAX_SOURCE_SIDE) {
    return { source: decoded, width: decoded.width, height: decoded.height };
  }
  const k = MAX_SOURCE_SIDE / longest;
  const source = await createImageBitmap(decoded, {
    resizeWidth: Math.round(decoded.width * k),
    resizeHeight: Math.round(decoded.height * k),
    resizeQuality: 'high',
  });
  decoded.close();
  return { source, width: source.width, height: source.height };
}

function square(size: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas is not available.');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) reject(new Error('The photo could not be encoded.'));
        else resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });

/** The crop as a 1 024 px JPEG and its 256 px thumbnail, the gaps filled off-white. */
export async function renderPhoto(
  photo: LoadedPhoto,
  crop: Crop,
): Promise<{ photo: Blob; thumb: Blob }> {
  const big = square(PHOTO_SIZE);
  big.context.fillStyle = FILL;
  big.context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  const plan = drawPlan(crop, PHOTO_SIZE);
  big.context.translate(plan.dx, plan.dy);
  big.context.rotate(plan.radians);
  big.context.scale(plan.scale, plan.scale);
  big.context.drawImage(photo.source, -photo.width / 2, -photo.height / 2);

  const small = square(THUMB_SIZE);
  small.context.drawImage(big.canvas, 0, 0, THUMB_SIZE, THUMB_SIZE);
  const [photoBlob, thumbBlob] = await Promise.all([
    toJpeg(big.canvas, PHOTO_QUALITY),
    toJpeg(small.canvas, THUMB_QUALITY),
  ]);
  return { photo: photoBlob, thumb: thumbBlob };
}
