import { getExpensePhoto, uploadExpensePhoto } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useId, useRef, useState } from 'react';

import { apiUpload, buildUrl, isApiError } from '@/shared/api';
import { isImage, resizeImage } from '@/shared/lib/image-resize';
import { Button, Lightbox, toastBus } from '@/shared/ui';

import type { PhotoRef } from '../model/form';
import styles from './ExpenseForm.module.css';

/** 5 MB after resizing (04 §B.11). */
const MAX_BYTES = 5 * 1024 * 1024;

/** The photo's same-origin URL (#65, cookie session). */
export const photoUrl = (fileId: string): string =>
  buildUrl(getExpensePhoto.path, { fileId }, undefined).toString();

/**
 * "Bill photo (optional)" (03 C.14): pick → resize (≤ 1 100 px, JPEG q 0.72) → upload with
 * progress → attached (View / Replace / Remove). `onUploading` lets the form disable Save.
 */
export function PhotoField({
  photo,
  onChange,
  onUploading,
}: {
  photo: PhotoRef | null;
  onChange: (photo: PhotoRef | null) => void;
  onUploading: (uploading: boolean) => void;
}): ReactElement {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [viewing, setViewing] = useState(false);

  const pick = async (file: File) => {
    if (!isImage(file)) {
      toastBus.show({ tone: 'alert', text: 'Pick a photo (JPG or PNG)' });
      return;
    }
    // Busy from the moment a photo is picked: Save waits for the resize and the upload.
    setProgress(0);
    onUploading(true);
    let resized: Blob;
    try {
      resized = await resizeImage(file);
    } catch {
      setProgress(null);
      onUploading(false);
      toastBus.show({ tone: 'alert', text: 'Pick a photo (JPG or PNG)' });
      return;
    }
    if (resized.size > MAX_BYTES) {
      setProgress(null);
      onUploading(false);
      toastBus.show({ tone: 'alert', text: 'This photo is too big. Pick one under 5 MB.' });
      return;
    }
    try {
      const saved = await apiUpload(uploadExpensePhoto, 'photo', resized, setProgress, file.name);
      onChange({ fileId: saved.fileId, label: file.name });
    } catch (error) {
      const text =
        isApiError(error) && error.code !== 'NETWORK' && error.status < 500
          ? error.message
          : "Couldn't upload the photo. Try again.";
      toastBus.show({ tone: 'error', text });
    } finally {
      setProgress(null);
      onUploading(false);
    }
  };

  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldLabel} htmlFor={inputId}>
        Bill photo (optional)
      </label>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/*"
        className="vp-visually-hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file !== undefined) void pick(file);
        }}
      />
      {progress !== null ? (
        <div className={styles.photoTile} role="status">
          <span>Uploading… {progress}%</span>
          <span className={styles.progress}>
            <span className={styles.progressBar} style={{ width: `${String(progress)}%` }} />
          </span>
        </div>
      ) : photo === null ? (
        <button type="button" className={styles.dropRow} onClick={() => input.current?.click()}>
          <Icon name="camera" />
          <span className={styles.dropText}>
            <span>Take a photo or upload the bill</span>
            <span className={styles.dropSub}>JPG or PNG · kept with this expense</span>
          </span>
        </button>
      ) : (
        <div className={styles.photoTile}>
          <img src={photoUrl(photo.fileId)} alt="" className={styles.thumb} />
          <span className={styles.photoText}>
            <span className={styles.photoTitle}>Bill photo attached</span>
            <span className={styles.dropSub}>{photo.label}</span>
          </span>
          <Button
            variant="ghost"
            size={32}
            onClick={() => {
              setViewing(true);
            }}
          >
            View
          </Button>
          <Button variant="ghost" size={32} onClick={() => input.current?.click()}>
            Replace
          </Button>
          <Button
            variant="dangerGhost"
            size={32}
            onClick={() => {
              onChange(null);
            }}
          >
            Remove
          </Button>
        </div>
      )}
      {viewing && photo !== null ? (
        <Lightbox
          src={photoUrl(photo.fileId)}
          alt="Bill photo"
          onClose={() => {
            setViewing(false);
          }}
        />
      ) : null}
    </div>
  );
}
