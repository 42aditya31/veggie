import { getProductPhoto, type ProductPhoto, uploadProductPhoto } from '@vp/admin-contracts';

import { apiUploadFiles, buildUrl } from '@/shared/api';

/** A product photo's same-origin URL (#99, cookie session; cached for a year, files never change). */
export const productPhotoUrl = (fileId: string): string =>
  buildUrl(getProductPhoto.path, { fileId }, undefined).toString();

/**
 * #98: the cropped photo and its thumbnail in one request, with progress. The photo joins the
 * product only when the drawer saves (spec 16 §3.3); `signal` cancels the upload.
 */
export function uploadPhoto(
  photo: Blob,
  thumb: Blob,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<ProductPhoto> {
  return apiUploadFiles(
    uploadProductPhoto,
    [
      { field: 'photo', file: photo, filename: 'photo.jpg' },
      { field: 'thumb', file: thumb, filename: 'thumb.jpg' },
    ],
    onProgress,
    signal,
  );
}
