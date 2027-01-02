/** Calendar dates are local "YYYY-MM-DD" strings. Never derive them from
 * toISOString(), which is UTC and a day behind in Thailand before 07:00. */

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayIso(): string {
  return toIsoDate(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

export function diffDays(fromIso: string, toIso: string): number {
  return Math.round(
    (parseIsoDate(toIso).getTime() - parseIsoDate(fromIso).getTime()) / 86400000
  );
}

/** "YYYY-MM" keys for the `count` months ending with the month of `todayIso`. */
export function lastMonthKeys(todayIso: string, count: number): string[] {
  const now = parseIsoDate(todayIso);
  return Array.from({ length: count }, (_, i) =>
    toIsoDate(
      new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1)
    ).slice(0, 7)
  );
}

/** A day of a month, moved back to the month's last day when it is shorter. */
export function dayInMonth(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return toIsoDate(new Date(year, month, Math.min(day, lastDay)));
}

/** The first date on or after `fromIso` that falls on `day` of a month. */
export function nextDayOfMonth(fromIso: string, day: number): string {
  const from = parseIsoDate(fromIso);
  const sameMonth = dayInMonth(from.getFullYear(), from.getMonth(), day);
  return sameMonth >= fromIso
    ? sameMonth
    : dayInMonth(from.getFullYear(), from.getMonth() + 1, day);
}
