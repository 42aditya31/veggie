import { useEffect, useState } from 'react';

export const CANVAS_W = 1366;
export const CANVAS_H = 768;

/** The designed canvas scaled down to fit the window, never up (05 §B.12). */
export function fitScale(innerWidth: number, innerHeight: number): number {
  return Math.min(1, (innerWidth - 16) / CANVAS_W, (innerHeight - 16) / CANVAS_H);
}

export function useFitScale(): number {
  const [scale, setScale] = useState(() => fitScale(window.innerWidth, window.innerHeight));
  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setScale(fitScale(window.innerWidth, window.innerHeight));
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, []);
  return scale;
}
