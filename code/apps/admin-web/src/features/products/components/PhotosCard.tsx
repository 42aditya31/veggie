import { MAX_PRODUCT_PHOTOS, type ProductPhoto } from '@vp/admin-contracts';
import { Icon, type IconName } from '@vp/ui-tokens/icons';
import { type DragEvent, type ReactElement, useState } from 'react';

import { productPhotoUrl } from '../api/photos';
import { photoMoves } from '../model/product-form';
import { ProductPhotoModal } from './ProductPhotoModal';
import styles from './Products.module.css';

/** Where the popup's photo goes: a new photo at the end, or in place of one. */
interface Target {
  index: number;
  replace: boolean;
  file?: File;
}

const SLOTS = Array.from({ length: MAX_PRODUCT_PHOTOS }, (_v, i) => i);

const slotName = (index: number): string =>
  index === 0 ? 'main photo' : `photo ${String(index + 1)}`;

/**
 * "Photos" card in the product drawer (spec 16 §4.5): the main photo large, two more small. An
 * empty slot opens "Add photo" (click, or drop a file on it); a filled one offers Replace / Remove
 * (main) or Make main / remove (others). Changes reach the server with "Save product".
 */
export function PhotosCard({
  productName,
  icon,
  photos,
  savedIds,
  onChange,
}: {
  productName: string;
  icon: IconName;
  photos: readonly ProductPhoto[];
  /** File ids the product already has: the others get the "New" chip. */
  savedIds: ReadonlySet<string>;
  onChange: (photos: ProductPhoto[]) => void;
}): ReactElement {
  const [target, setTarget] = useState<Target | null>(null);
  const [overSlot, setOverSlot] = useState<number | null>(null);
  const name = productName.trim() === '' ? 'New product' : productName.trim();

  const onUploaded = (photo: ProductPhoto) => {
    if (target === null) return;
    onChange(
      target.replace
        ? photoMoves.replace(photos, target.index, photo)
        : photoMoves.add(photos, photo),
    );
    setTarget(null);
  };

  /** Empty slot: the next free place (the photos stay in a row, main first). */
  const addAt = (file?: File): Target => ({
    index: photos.length,
    replace: false,
    ...(file ? { file } : {}),
  });

  const dropOn = (index: number) => ({
    onDragEnter: (event: DragEvent) => {
      event.preventDefault();
      setOverSlot(index);
    },
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setOverSlot(index);
    },
    onDragLeave: () => {
      setOverSlot(null);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOverSlot(null);
      const file = event.dataTransfer.files[0];
      if (file === undefined) return;
      setTarget(index < photos.length ? { index, replace: true, file } : addAt(file));
    },
  });

  const slotClass = (index: number, filled: boolean): string =>
    [
      styles.slot,
      index === 0 ? styles.mainSlot : styles.smallSlot,
      filled ? styles.filled : '',
      overSlot === index ? styles.slotOver : '',
    ]
      .filter(Boolean)
      .join(' ');

  const renderSlot = (index: number): ReactElement => {
    const photo = photos[index];
    if (photo === undefined) {
      const add = () => {
        setTarget(addAt());
      };
      return index === 0 ? (
        <button
          key={index}
          type="button"
          className={slotClass(index, false)}
          onClick={add}
          {...dropOn(index)}
        >
          <Icon name={icon} />
          <span className={styles.slotText}>
            Add photo
            <br />
            drop or click · square
          </span>
        </button>
      ) : (
        <button
          key={index}
          type="button"
          className={slotClass(index, false)}
          aria-label={`Add photo ${String(index + 1)}`}
          onClick={add}
          {...dropOn(index)}
        >
          <Icon name="plus" />
        </button>
      );
    }
    const isMain = index === 0;
    const isNew = !savedIds.has(photo.fileId);
    return (
      <div
        key={photo.fileId}
        className={slotClass(index, true)}
        data-testid={`photo-slot-${String(index)}`}
        {...dropOn(index)}
      >
        <img
          className={styles.slotImage}
          src={productPhotoUrl(isMain ? photo.fileId : photo.thumbFileId)}
          alt={isMain ? 'Main photo' : `Photo ${String(index + 1)}`}
          draggable={false}
        />
        {isMain ? <span className={styles.slotChip}>Main</span> : null}
        {isNew ? <span className={`${styles.slotChip} ${styles.newChip}`}>New</span> : null}
        {isMain ? (
          <div className={styles.slotActions}>
            <button
              type="button"
              className={styles.pill}
              onClick={() => {
                setTarget({ index, replace: true });
              }}
            >
              Replace
            </button>
            <button
              type="button"
              className={`${styles.pill} ${styles.pillDanger}`}
              onClick={() => {
                onChange(photoMoves.remove(photos, index));
              }}
            >
              Remove
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className={styles.removeDot}
              aria-label={`Remove photo ${String(index + 1)}`}
              onClick={() => {
                onChange(photoMoves.remove(photos, index));
              }}
            >
              <Icon name="x" />
            </button>
            <div className={styles.slotActions}>
              <button
                type="button"
                className={styles.pill}
                onClick={() => {
                  onChange(photoMoves.makeMain(photos, index));
                }}
              >
                Make main
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const [main, ...rest] = SLOTS;
  return (
    <section className={styles.card} aria-label="Photos">
      <h3 className={styles.cardTitle}>Photos</h3>
      <div className={styles.photos}>
        {main === undefined ? null : renderSlot(main)}
        <div className={styles.slots}>{rest.map(renderSlot)}</div>
      </div>
      <span className={styles.cardSub}>
        {photos.length === 0
          ? 'Up to 3 photos. The first one shows in lists.'
          : 'Photos save with the product.'}
      </span>
      {target === null ? null : (
        <ProductPhotoModal
          subtitle={`${name} · ${slotName(target.replace ? target.index : photos.length)}`}
          {...(target.file ? { initialFile: target.file } : {})}
          onUploaded={onUploaded}
          onClose={() => {
            setTarget(null);
          }}
        />
      )}
    </section>
  );
}
