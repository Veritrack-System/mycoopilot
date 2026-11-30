const MIN_DELAY_MS = 30_000;
const MAX_DELAY_MS = 60 * 60 * 1000;

/** Exponential backoff with ±20% jitter. `attempts` is the count after this failure. */
export function nextRunAt(attempts: number, now: Date, random: () => number = Math.random): Date {
  const base = Math.min(MIN_DELAY_MS * 2 ** Math.max(attempts, 0), MAX_DELAY_MS);
  const jitter = base * 0.2 * (random() * 2 - 1);
  return new Date(now.getTime() + base + jitter);
}
