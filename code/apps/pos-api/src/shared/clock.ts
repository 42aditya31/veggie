/** Time source for services (11 §5): tests inject a fixed clock, production uses the system time. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
