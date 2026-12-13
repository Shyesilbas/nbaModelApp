/**
 * Calendar days and clock times, in one place. Game dates are US (New York) days; tip-off times are
 * shown in Istanbul time; coin days (daily coins) are Istanbul days.
 */

export const US_TZ = "America/New_York";
export const TR_TZ = "Europe/Istanbul";

const pad = (n: number) => String(n).padStart(2, "0");
const locale = (tr: boolean) => (tr ? "tr-TR" : "en-US");

/** The calendar day of `now` in `timeZone`, as YYYY-MM-DD. */
export function dayIn(now: Date, timeZone = US_TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

/** The US (New York) day `offset` days from today, as YYYY-MM-DD. */
export function usDate(offset = 0, now: Date = new Date()): string {
  const us = new Date(now.toLocaleString("en-US", { timeZone: US_TZ }));
  us.setDate(us.getDate() + offset);
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

/** Monday of the US week `weeksAgo` weeks before the current one, as YYYY-MM-DD (weeks run Monday to Sunday). */
export function usWeekStart(weeksAgo = 0, now: Date = new Date()): string {
  const us = new Date(now.toLocaleString("en-US", { timeZone: US_TZ }));
  us.setDate(us.getDate() - ((us.getDay() + 6) % 7) - weeksAgo * 7);
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

/** The Monday after `monday` (YYYY-MM-DD), so a week is `[monday, nextMonday)`. */
export function nextWeekStart(monday: string): string {
  const d = new Date(`${monday}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

/** Tip-off clock in Istanbul time, 24-hour ("03:30"). */
export const tipTime = (iso: string, tr: boolean) =>
  new Intl.DateTimeFormat(locale(tr), { timeZone: TR_TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

/** A game day (YYYY-MM-DD) as "13 Ara" / "Dec 13". */
export const dayLabel = (isoDay: string, tr: boolean) =>
  new Intl.DateTimeFormat(locale(tr), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${isoDay}T12:00:00Z`));

/** A game day (YYYY-MM-DD) as "13 Aralık 2026" / "December 13, 2026". */
export const longDayLabel = (isoDay: string, tr: boolean) =>
  new Intl.DateTimeFormat(locale(tr), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${isoDay}T12:00:00Z`),
  );

/** "vs CHA" when `team` is at home, "@ CHA" away, "" when the game is unknown. */
export const matchupText = (team: string, home: string | null | undefined, away: string | null | undefined) =>
  !home || !away ? "" : home === team ? `vs ${away}` : `@ ${home}`;
