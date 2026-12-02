import type { Database } from '@vp/database';

/** `platform.files`: one row per stored bill photo (04 §B.11, 14 §4.1). */
export function createFilesRepository() {
  return {
    find: (db: Database, fileId: string) =>
      db
        .selectFrom('platform.files')
        .select(['id', 'storage_key', 'mime_type', 'size_bytes', 'sha256', 'created_by_user_id'])
        .where('id', '=', fileId)
        .executeTakeFirst(),

    async insert(
      db: Database,
      file: {
        id: string;
        storageKey: string;
        mimeType: string;
        sizeBytes: number;
        sha256: Buffer;
        createdByUserId: number;
      },
    ): Promise<void> {
      await db
        .insertInto('platform.files')
        .values({
          id: file.id,
          storage_key: file.storageKey,
          mime_type: file.mimeType,
          size_bytes: file.sizeBytes,
          sha256: file.sha256,
          created_by_user_id: file.createdByUserId,
        })
        .execute();
    },
  };
}

export type FilesRepository = ReturnType<typeof createFilesRepository>;
