import pg from 'pg';

/**
 * The constraint behind a unique violation (23505), else undefined. Services check first and use
 * this for the race where a parallel request takes the value in between (constraint names: 14 §1).
 */
export function uniqueViolation(error: unknown): string | undefined {
  return error instanceof pg.DatabaseError && error.code === '23505' ? error.constraint : undefined;
}
