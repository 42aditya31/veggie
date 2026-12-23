import type { ProductPhoto } from '@vp/admin-contracts';
import { Icon } from '@vp/ui-tokens/icons';
import {
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { isApiError } from '@/shared/api';
import { Button, Modal } from '@/shared/ui';

import { uploadPhoto } from '../api/photos';
import {
  type Crop,
  cssTransform,
  moveBy,
  rotate,
  SLIDER_STEPS,
  sliderOf,
  smallSide,
  startCrop,
  zoomBy,
  zoomFromSlider,
} from '../model/photo-crop';
import { isPhotoFile, type LoadedPhoto, loadPhoto, renderPhoto } from '../model/photo-image';
import styles from './ProductPhotoModal.module.css';

/** Copy from the approved popup (spec 16 §4, mockup 16-product-photo-popup.html). */
const PICK_A_PHOTO = 'Pick a photo (JPG or PNG)';
const UPLOAD_FAILED = "Couldn't upload the photo. Check the internet and try again.";
const MOVE_STEP = 8;
const MOVE_STEP_BIG = 40;

type Phase = 'choose' | 'adjust' | 'uploading' | 'failed';

/**
 * "Add photo" (spec 16 §4): choose (pick, drop or paste) → make it square (drag, zoom, rotate) →
 * "Use photo" crops it in the browser to a 1 024 px JPEG and a 256 px thumbnail and uploads both.
 * The photo joins the product when the drawer saves. A failed upload keeps the crop.
 */
export function ProductPhotoModal({
  subtitle,
  initialFile,
  onUploaded,
  onClose,
}: {
  /** "Tomato · main photo" / "Tomato · photo 2". */
  subtitle: string;
  /** A file dropped on a photo slot: the popup opens with it. */
  initialFile?: File;
  onUploaded: (photo: ProductPhoto) => void;
  onClose: () => void;
}): ReactElement {
  const [phase, setPhase] = useState<Phase>('choose');
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [pickError, setPickError] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [over, setOver] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const loadSeq = useRef(0);
  const photoRef = useRef<LoadedPhoto | null>(null);

  const busy = phase === 'uploading';

  const open = useCallback(async (file: Blob | undefined) => {
    if (file === undefined) return;
    setPickError(false);
    if (!isPhotoFile(file)) {
      setPickError(true);
      return;
    }
    const seq = ++loadSeq.current;
    let loaded: LoadedPhoto;
    try {
      loaded = await loadPhoto(file);
    } catch {
      if (seq === loadSeq.current) setPickError(true);
      return;
    }
    if (seq !== loadSeq.current) {
      loaded.source.close();
      return;
    }
    photoRef.current?.source.close();
    photoRef.current = loaded;
    setPhoto(loaded);
    setCrop(startCrop(loaded.width, loaded.height));
    setTouched(false);
    setUploadError(null);
    setPhase('adjust');
  }, []);

  // A file dropped on a card slot opens straight in "adjust".
  const started = useRef(false);
  useEffect(() => {
    if (started.current || initialFile === undefined) return;
    started.current = true;
    void open(initialFile);
  }, [initialFile, open]);

  // The photo is drawn once into the stage canvas; moving and zooming are CSS transforms.
  useEffect(() => {
    const target = canvas.current;
    if (photo === null || target === null) return;
    target.width = photo.width;
    target.height = photo.height;
    target.getContext('2d')?.drawImage(photo.source, 0, 0);
    stage.current?.focus();
  }, [photo]);

  // Ctrl+V pastes a photo while choosing or adjusting.
  useEffect(() => {
    if (busy) return undefined;
    const onPaste = (event: ClipboardEvent) => {
      const item = [...(event.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
      const file = item?.getAsFile() ?? undefined;
      if (file !== undefined) {
        event.preventDefault();
        void open(file);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('paste', onPaste);
    };
  }, [busy, open]);

  // The wheel zooms; it needs a non-passive listener to keep the page from scrolling.
  const hasCrop = crop !== null;
  useEffect(() => {
    const target = stage.current;
    if (target === null || !hasCrop) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (busy) return;
      setTouched(true);
      setCrop((c) => (c === null ? c : zoomBy(c, event.deltaY < 0 ? 1.08 : 1 / 1.08)));
    };
    target.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      target.removeEventListener('wheel', onWheel);
    };
  }, [busy, hasCrop]);

  // Nothing is left running when the popup closes.
  useEffect(
    () => () => {
      abort.current?.abort();
      photoRef.current?.source.close();
    },
    [],
  );

  const close = () => {
    abort.current?.abort();
    onClose();
  };

  const use = async () => {
    if (photo === null || crop === null || busy) return;
    setPhase('uploading');
    setUploadError(null);
    setProgress(0);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const files = await renderPhoto(photo, crop);
      const saved = await uploadPhoto(files.photo, files.thumb, setProgress, controller.signal);
      onUploaded(saved);
    } catch (error) {
      if (controller.signal.aborted) return;
      setUploadError(
        isApiError(error) && error.code !== 'NETWORK' && error.status > 0 && error.status < 500
          ? error.message
          : UPLOAD_FAILED,
      );
      setPhase('failed');
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void open(event.dataTransfer.files[0]);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (crop === null || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
    setTouched(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const last = pointer.current;
    if (last === null) return;
    pointer.current = { x: event.clientX, y: event.clientY };
    setCrop((c) => (c === null ? c : moveBy(c, event.clientX - last.x, event.clientY - last.y)));
  };
  const endDrag = () => {
    pointer.current = null;
    setDragging(false);
  };

  const onStageKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (crop === null || busy) return;
    const step = event.shiftKey ? MOVE_STEP_BIG : MOVE_STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move !== undefined) {
      event.preventDefault();
      setTouched(true);
      setCrop(moveBy(crop, move[0], move[1]));
    } else if (event.key === '+' || event.key === '=') {
      setCrop(zoomBy(crop, 1.1));
    } else if (event.key === '-') {
      setCrop(zoomBy(crop, 1 / 1.1));
    }
  };

  const small = crop === null ? null : smallSide(crop);
  const slider = crop === null ? 0 : sliderOf(crop);
  // The slider track is filled up to the thumb (same as the mockup).
  const sliderFill: CSSProperties & Record<'--fill', string> = {
    '--fill': `${String(slider / (SLIDER_STEPS / 100))}%`,
  };
  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      className="vp-visually-hidden"
      tabIndex={-1}
      aria-hidden="true"
      data-testid="photo-file"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        void open(file);
      }}
    />
  );

  return (
    <Modal title="Add photo" width={480} onClose={close} dismissable={!busy}>
      <span className={styles.sub}>{subtitle}</span>
      {fileInput}
      {phase === 'choose' ? (
        <>
          <div
            className={[styles.drop, over ? styles.over : ''].filter(Boolean).join(' ')}
            data-testid="photo-drop"
            onDragEnter={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => {
              setOver(false);
            }}
            onDrop={onDrop}
          >
            <span className={styles.badge} aria-hidden="true">
              <Icon name="image" />
            </span>
            <span className={styles.dropTitle}>{over ? 'Drop to add' : 'Drop a photo here'}</span>
            <span className={styles.dropOr}>{over ? 'One photo at a time' : 'or'}</span>
            {over ? null : (
              <Button variant="secondary" icon="camera" onClick={() => input.current?.click()}>
                Choose photo
              </Button>
            )}
          </div>
          {pickError ? <ErrorNote text={PICK_A_PHOTO} /> : null}
          <p className={styles.hint}>
            JPG or PNG · a plain light background looks best · paste with
            <kbd className={styles.kbd}>Ctrl</kbd>
            <kbd className={styles.kbd}>V</kbd>
          </p>
        </>
      ) : (
        <>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a 2-D position control: drag and arrow keys move the photo; ARIA has no 2-D slider */}
          <div
            ref={stage}
            className={[
              styles.stage,
              dragging ? styles.dragging : '',
              touched ? styles.touched : '',
              busy ? styles.busy : '',
              phase === 'failed' ? styles.failed : '',
            ]
              .filter(Boolean)
              .join(' ')}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the same control must take focus for its keys
            tabIndex={0}
            role="application"
            aria-roledescription="photo position"
            aria-label="Photo position. Drag or use the arrow keys to move, plus and minus to zoom."
            data-testid="photo-stage"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onStageKey}
          >
            {photo !== null && crop !== null ? (
              <canvas
                ref={canvas}
                className={styles.photo}
                style={{
                  width: `${String(photo.width)}px`,
                  height: `${String(photo.height)}px`,
                  transform: cssTransform(crop),
                }}
                data-testid="photo-canvas"
                aria-hidden="true"
              />
            ) : null}
            <div className={styles.grid} aria-hidden="true" />
            <span className={styles.chip} aria-hidden="true">
              Drag to move · scroll to zoom
            </span>
            {busy ? (
              <div className={styles.veil} role="status">
                <span className={styles.veilText}>Uploading… {progress}%</span>
                <span className={styles.bar}>
                  <span style={{ width: `${String(progress)}%` }} />
                </span>
              </div>
            ) : null}
          </div>
          {phase !== 'failed' ? (
            <div className={styles.controls}>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Zoom out"
                disabled={busy}
                onClick={() => {
                  if (crop !== null) setCrop(zoomBy(crop, 1 / 1.15));
                }}
              >
                <Icon name="minus" />
              </button>
              <input
                type="range"
                className={styles.range}
                min={0}
                max={SLIDER_STEPS}
                value={slider}
                aria-label="Zoom"
                disabled={busy}
                style={sliderFill}
                onChange={(event) => {
                  if (crop !== null) setCrop(zoomFromSlider(crop, Number(event.target.value)));
                }}
              />
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Zoom in"
                disabled={busy}
                onClick={() => {
                  if (crop !== null) setCrop(zoomBy(crop, 1.15));
                }}
              >
                <Icon name="plus" />
              </button>
              <span className={styles.sep} aria-hidden="true" />
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Rotate"
                disabled={busy}
                onClick={() => {
                  if (crop !== null) setCrop(rotate(crop));
                }}
              >
                <Icon name="rotate" />
              </button>
            </div>
          ) : null}
          {phase === 'adjust' && small !== null ? (
            <p className={`${styles.note} ${styles.amber}`}>
              <Icon name="alert" />
              <span>This photo is small ({small} px). It may look soft on big screens.</span>
            </p>
          ) : null}
          {pickError ? <ErrorNote text={PICK_A_PHOTO} /> : null}
          {phase === 'failed' && uploadError !== null ? <ErrorNote text={uploadError} /> : null}
        </>
      )}
      <div className={styles.foot}>
        {phase === 'adjust' || phase === 'failed' ? (
          <Button variant="ghost" onClick={() => input.current?.click()}>
            Choose another
          </Button>
        ) : null}
        <span className={styles.spacer} />
        <Button variant="secondary" onClick={close}>
          Cancel
        </Button>
        <Button disabled={phase === 'choose'} loading={busy} onClick={() => void use()}>
          {phase === 'failed' ? 'Try again' : 'Use photo'}
        </Button>
      </div>
    </Modal>
  );
}

function ErrorNote({ text }: { text: string }): ReactElement {
  return (
    <p className={`${styles.note} ${styles.danger}`} role="alert">
      <Icon name="xCircle" />
      <span>{text}</span>
    </p>
  );
}
