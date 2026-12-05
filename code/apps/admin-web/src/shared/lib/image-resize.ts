/** The longest side after resizing (03 C.14 `readPhoto` [Confirmed]). */
export const MAX_PHOTO_SIDE = 1_100;
const JPEG_QUALITY = 0.72;

export const isImage = (file: File): boolean => file.type.startsWith('image/');

/** Scales (never up) so the longest side is at most `max`. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Resizes a picked photo in the browser: longest side ≤ 1 100 px, re-encoded as JPEG q 0.72.
 * Canvas-based, so it runs in browsers only (tests inject their own resizer).
 */
export async function resizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_PHOTO_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas is not available.');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) reject(new Error('The photo could not be encoded.'));
        else resolve(blob);
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}
