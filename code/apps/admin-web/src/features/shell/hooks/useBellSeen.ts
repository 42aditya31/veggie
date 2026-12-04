import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';

/** A stored `seq` (trust boundary: localStorage is user-editable, 03 E.4). */
const StoredSeq = z
  .string()
  .regex(/^\d{1,16}$/)
  .transform(Number);

const keyFor = (userId: number) => `vp-admin:bell-seen:${String(userId)}`;

function readSeen(userId: number): number {
  try {
    const parsed = StoredSeq.safeParse(localStorage.getItem(keyFor(userId)));
    return parsed.success ? parsed.data : 0;
  } catch {
    return 0;
  }
}

/**
 * The bell's "seen" marker (03 B.6): the newest activity `seq` the user has seen, per user, in
 * localStorage (a UI preference, 11 §4). Unseen = the newest `seq` in the feed is greater.
 */
export function useBellSeen(
  userId: number,
  newestSeq: number | null,
): { unseen: boolean; markSeen: () => void } {
  const [seen, setSeen] = useState(() => readSeen(userId));
  // A pure state update, so it may run while rendering; the effect below stores it.
  const markSeen = useCallback(() => {
    if (newestSeq !== null) setSeen((current) => Math.max(current, newestSeq));
  }, [newestSeq]);
  useEffect(() => {
    if (seen === 0) return;
    try {
      localStorage.setItem(keyFor(userId), String(seen));
    } catch {
      // Storage full or blocked: the marker lasts for this page only.
    }
  }, [seen, userId]);
  return { unseen: newestSeq !== null && newestSeq > seen, markSeen };
}
