import { describe, expect, it } from 'vitest';

import { createStability, STEADY_MS } from './stability';

/** Feeds readings `every` ms apart, like a scale line stream. */
function feed(s: ReturnType<typeof createStability>, every = 30) {
  let t = 0;
  return (g: number, st = false) => {
    const r = s.push(g, st, t);
    t += every;
    return r;
  };
}

describe('steadiness (05 §D.2)', () => {
  it('is steady at once with the ST token', () => {
    const push = feed(createStability());
    expect(push(1235, true)).toEqual({ grossMilli: 1235, stable: true });
  });

  it('needs the weight within 2 g for 0.5 s, not just 3 readings', () => {
    const push = feed(createStability(), 30);
    // 3 equal readings 60 ms apart: a scale repeating a value while it still moves.
    expect(push(1000).stable).toBe(false);
    expect(push(1000).stable).toBe(false);
    expect(push(1000).stable).toBe(false);
    let last = push(1001);
    for (let i = 0; i < STEADY_MS / 30; i++) last = push(1000);
    expect(last).toEqual({ grossMilli: 1000, stable: true });
  });

  it('repeated values while the weight climbs never read as steady', () => {
    const push = feed(createStability(), 27);
    const seen: boolean[] = [];
    // A scale updating every ~110 ms and sending each value 4 times, climbing to 444 g.
    for (const g of [0, 60, 150, 260, 350, 410, 440, 443]) {
      for (let i = 0; i < 4; i++) seen.push(push(g).stable);
    }
    expect(seen.every((v) => !v)).toBe(true);
  });

  it('holds a steady weight through 1–2 g jitter, so the status does not flicker', () => {
    const push = feed(createStability());
    for (let i = 0; i < 20; i++) push(590);
    expect(push(590)).toEqual({ grossMilli: 590, stable: true });
    for (const g of [592, 590, 593, 591, 588, 592, 592, 592, 592]) {
      expect(push(g)).toEqual({ grossMilli: 590, stable: true });
    }
  });

  it('drops the hold when the weight really moves (5 g or more)', () => {
    const push = feed(createStability());
    for (let i = 0; i < 20; i++) push(590);
    expect(push(595)).toEqual({ grossMilli: 595, stable: false });
    expect(push(0)).toEqual({ grossMilli: 0, stable: false });
  });

  it('a new steady weight 3 g or more away replaces the held one', () => {
    const push = feed(createStability());
    for (let i = 0; i < 20; i++) push(590);
    let last = push(593);
    for (let i = 0; i < 20; i++) last = push(593);
    expect(last).toEqual({ grossMilli: 593, stable: true });
  });

  it('markUnstable makes the readings qualify again', () => {
    const s = createStability();
    for (let t = 0; t <= 600; t += 30) s.push(500, false, t);
    expect(s.push(500, false, 630).stable).toBe(true);
    s.reset();
    expect(s.push(500, false, 660).stable).toBe(false);
    expect(s.push(500, false, 700).stable).toBe(false);
    expect(s.push(500, false, 660 + STEADY_MS).stable).toBe(true);
  });
});
