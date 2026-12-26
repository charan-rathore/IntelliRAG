/**
 * Searches cost money and the page is open to everyone, so each visitor gets a
 * few an hour and the whole server gets a fixed number a day. Counted in
 * memory: a new server starts from zero, so also set a budget on the key.
 */
export type Limits = { perVisitorHour: number; perDay: number };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function allowance({ perVisitorHour, perDay }: Limits) {
  const visitors = new Map<string, number[]>();
  let today: number[] = [];

  return function take(visitor: string, now = Date.now()): boolean {
    today = today.filter((at) => now - at < DAY);
    const recent = (visitors.get(visitor) ?? []).filter((at) => now - at < HOUR);
    if (today.length >= perDay || recent.length >= perVisitorHour) return false;

    today.push(now);
    visitors.set(visitor, [...recent, now]);
    // Drop visitors who haven't searched for an hour, so the list can't grow for ever.
    for (const [who, times] of visitors) if (times.every((at) => now - at >= HOUR)) visitors.delete(who);
    return true;
  };
}
