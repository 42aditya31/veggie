import { businessDate } from '@vp/domain';
import { useEffect, useState } from 'react';

const DAY_MS = 24 * 60 * 60_000;
const IST_OFFSET_MS = 330 * 60_000;

/** Milliseconds until the next Asia/Kolkata midnight (plus a second of slack). */
function untilNextMidnight(now: Date): number {
  const local = now.getTime() + IST_OFFSET_MS;
  return DAY_MS - (local % DAY_MS) + 1_000;
}

/**
 * Today's business date (Asia/Kolkata) that moves on at midnight and when the tab regains focus,
 * so a page left open overnight asks for the new day.
 */
export function useBusinessDate(): string {
  const [today, setToday] = useState(() => businessDate(new Date()));
  useEffect(() => {
    const check = () => {
      setToday(businessDate(new Date()));
    };
    const timer = setTimeout(check, untilNextMidnight(new Date()));
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);
  return today;
}
