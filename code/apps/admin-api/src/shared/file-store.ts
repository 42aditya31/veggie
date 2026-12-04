import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, type ReadStream } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Bill photos on disk under `FILES_DIR` (04 §B.11). Paths come only from `platform.files`
 * storage keys or are made here, never taken from a request, and must stay inside the directory.
 */

/** JPEG or PNG, told apart by their first bytes, never by what the client says (04 §B.11). */
const IMAGE_KINDS = [
  { mimeType: 'image/jpeg', extension: 'jpg', magic: Buffer.from([0xff, 0xd8, 0xff]) },
  {
    mimeType: 'image/png',
    extension: 'png',
    magic: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
] as const;
type ImageKind = (typeof IMAGE_KINDS)[number];
const LONGEST_MAGIC = 8;

/** The kind the first bytes show, `undefined` while they could still be one, else `null`. */
function sniff(head: Buffer, complete: boolean): ImageKind | null | undefined {
  const kind = IMAGE_KINDS.find(
    (k) => head.length >= k.magic.length && head.subarray(0, k.magic.length).equals(k.magic),
  );
  if (kind) return kind;
  const couldBe = IMAGE_KINDS.some(
    (k) => head.length < k.magic.length && k.magic.subarray(0, head.length).equals(head),
  );
  return couldBe && !complete ? undefined : null;
}

/** The upload is not a JPEG or PNG. */
export class NotAnImageError extends Error {
  constructor() {
    super('not a JPEG or PNG');
    this.name = 'NotAnImageError';
  }
}

/** An upload written to `tmp/`, not yet moved into place. */
export interface ReceivedImage {
  tmpPath: string;
  mimeType: ImageKind['mimeType'];
  extension: ImageKind['extension'];
  sizeBytes: number;
  sha256: Buffer;
}

export function createFileStore(filesDir: string) {
  const root = path.resolve(filesDir);

  const pathOf = (storageKey: string): string => {
    const full = path.resolve(root, storageKey);
    if (!full.startsWith(`${root}${path.sep}`)) {
      throw new Error('storage key points outside FILES_DIR');
    }
    return full;
  };

  return {
    /** A stream of the stored bytes, or null when the file is missing on disk. */
    async read(storageKey: string): Promise<ReadStream | null> {
      try {
        const handle = await open(pathOf(storageKey), 'r');
        return handle.createReadStream();
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
      }
    },

    /**
     * Streams an upload to `tmp/<uuid>`, hashing it on the way and stopping at the first bytes
     * that are not a JPEG or PNG; flushed to disk before it resolves. Nothing is left behind
     * when it fails.
     */
    async receiveImage(source: Readable): Promise<ReceivedImage> {
      const tmpDir = path.join(root, 'tmp');
      await mkdir(tmpDir, { recursive: true });
      const tmpPath = path.join(tmpDir, randomUUID());
      const hash = createHash('sha256');
      let head = Buffer.alloc(0);
      let kind: ImageKind | undefined;
      let sizeBytes = 0;
      const check = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          sizeBytes += chunk.length;
          hash.update(chunk);
          if (kind === undefined) {
            head = Buffer.concat([head, chunk]).subarray(0, LONGEST_MAGIC);
            const found = sniff(head, false);
            if (found === null) {
              done(new NotAnImageError());
              return;
            }
            kind = found;
          }
          done(null, chunk);
        },
        flush(done) {
          kind ??= sniff(head, true) ?? undefined;
          done(kind ? null : new NotAnImageError());
        },
      });
      try {
        await pipeline(source, check, createWriteStream(tmpPath, { flags: 'wx', flush: true }));
      } catch (error) {
        await rm(tmpPath, { force: true });
        throw error;
      }
      if (!kind) throw new NotAnImageError();
      return {
        tmpPath,
        mimeType: kind.mimeType,
        extension: kind.extension,
        sizeBytes,
        sha256: hash.digest(),
      };
    },

    /** Moves a received upload to its storage key. */
    async keep(image: ReceivedImage, storageKey: string): Promise<void> {
      const target = pathOf(storageKey);
      await mkdir(path.dirname(target), { recursive: true });
      await rename(image.tmpPath, target);
    },

    async discard(image: ReceivedImage): Promise<void> {
      await rm(image.tmpPath, { force: true });
    },

    async remove(storageKey: string): Promise<void> {
      await rm(pathOf(storageKey), { force: true });
    },
  };
}

export type FileStore = ReturnType<typeof createFileStore>;
