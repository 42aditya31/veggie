import type { Logger } from '@vp/server-core';

import { HOUR_MS, JOB_LOCK_KEYS, ORPHAN_FILE_HOURS } from '@/config/constants';
import type { Clock } from '@/shared/clock';
import type { FileStore } from '@/shared/file-store';

import type { Job } from './scheduler';

/**
 * Removes uploads that no expense (deleted ones included) and no product photo uses, 24 h after
 * upload (04 §B.8, spec 16 §3.4). The row goes first, and only while still unused, so a photo
 * attached at that moment is kept; then the file. A file that cannot be removed stays on disk
 * with a warning; the others go on.
 */
export function orphanFilesJob(d: { clock: Clock; files: FileStore; logger: Logger }): Job {
  return {
    name: 'orphan-files',
    everyMs: 6 * HOUR_MS,
    lockKey: JOB_LOCK_KEYS.orphanFiles,
    async run(db) {
      const cutoff = new Date(d.clock.now().getTime() - ORPHAN_FILE_HOURS * HOUR_MS);
      const usedByExpense = (fileId: string) =>
        db.selectFrom('finance.expenses').select('id').where('photo_file_id', '=', fileId);
      const usedByProduct = (fileId: string) =>
        db
          .selectFrom('catalog.product_photos')
          .select('product_id')
          .where((eb) => eb.or([eb('file_id', '=', fileId), eb('thumb_file_id', '=', fileId)]));
      const candidates = await db
        .selectFrom('platform.files as f')
        .select(['f.id', 'f.storage_key'])
        .where('f.created_at', '<', cutoff)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('finance.expenses as e')
                .select('e.id')
                .whereRef('e.photo_file_id', '=', 'f.id'),
            ),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('catalog.product_photos as pp')
                .select('pp.product_id')
                .where((inner) =>
                  inner.or([
                    inner('pp.file_id', '=', inner.ref('f.id')),
                    inner('pp.thumb_file_id', '=', inner.ref('f.id')),
                  ]),
                ),
            ),
          ),
        )
        .execute();
      let removed = 0;
      for (const file of candidates) {
        const result = await db
          .deleteFrom('platform.files')
          .where('id', '=', file.id)
          .where((eb) => eb.not(eb.exists(usedByExpense(file.id))))
          .where((eb) => eb.not(eb.exists(usedByProduct(file.id))))
          .executeTakeFirst();
        if (Number(result.numDeletedRows) === 0) continue;
        try {
          await d.files.remove(file.storage_key);
          removed += 1;
        } catch (error) {
          d.logger.warn(
            { err: error, storageKey: file.storage_key },
            'unused photo could not be removed from disk',
          );
        }
      }
      return { removed };
    },
  };
}
