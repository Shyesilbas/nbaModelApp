/**
 * Game weeks for the coin leaderboard and the profile's weekly summary. Game dates are US dates, so
 * a week runs Monday to Sunday in New York time.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Monday of the US week `weeksAgo` weeks before the current one, as YYYY-MM-DD. */
export function usWeekStart(weeksAgo = 0, now: Date = new Date()): string {
  const us = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  us.setDate(us.getDate() - ((us.getDay() + 6) % 7) - weeksAgo * 7);
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

/** The Monday after `monday` (YYYY-MM-DD), so a week is `[monday, nextMonday)`. */
export function nextWeekStart(monday: string): string {
  const d = new Date(`${monday}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}
