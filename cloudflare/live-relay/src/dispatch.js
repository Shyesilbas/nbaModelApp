// GitHub Actions scheduler, run by the Worker's cron trigger every 5 minutes. GitHub drops most of its
// own scheduled runs, and an outside cron dispatching snapshot.yml every 10 minutes around the clock
// spent about 300 Actions minutes a day on runs with nothing to do. The Worker knows each game's
// tip-off (Supabase `games.start_utc`), so it starts the workflows only when there is work:
//
// - snapshot.yml when a game tips off in 25 to 30 minutes (freezes it with the newest injury report)
//   and again in 10 to 15 minutes (a second chance if the report was missing or a run failed; a game
//   already frozen is skipped, so that run is a no-op).
// - snapshot.yml once an hour (first run of the hour) from 15:00 UTC until the last tip-off of a game
//   day, so the Pages demo still follows injury status changes during the day (pages_stale.py).
// - morning-sync.yml at 06:45 and 07:45 UTC (a no-op when nothing is missing).
//
// Needs the secret GITHUB_DISPATCH_TOKEN: a fine-grained token for this repository with
// "Actions: Read and write". Without it each run logs that and dispatches nothing.

const REPO = "Shyesilbas/nbaModelApp";
const DEFAULT_SUPABASE_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co";
const RUN_MINUTES = 5;
const PRE_TIP_WINDOWS = [
  [25, 30],
  [10, 15],
];
const DAYTIME_FROM_UTC_HOUR = 15;
const DAYTIME_UNTIL_UTC_HOUR = 5;
const MORNING_SYNC_UTC_HOURS = [6, 7];
const MORNING_SYNC_MINUTE = 45;

/** Workflows to start at `now` for games with tip-offs `starts` (Date list). Pure, for tests. */
export function plan(now, starts) {
  const out = new Set();
  const ahead = starts.map((s) => (s - now) / 60_000);
  // (lo, hi]: with runs every 5 minutes each game falls in each window exactly once.
  if (PRE_TIP_WINDOWS.some(([lo, hi]) => ahead.some((m) => m > lo && m <= hi))) out.add("snapshot.yml");

  const minute = now.getUTCMinutes();
  const hour = now.getUTCHours();
  const firstOfHour = minute < RUN_MINUTES;
  // US game day in UTC: 15:00 to 04:59 next morning; only while a tip-off is still ahead.
  const gameHours = hour >= DAYTIME_FROM_UTC_HOUR || hour < DAYTIME_UNTIL_UTC_HOUR;
  if (firstOfHour && gameHours && ahead.some((m) => m > 0 && m < 14 * 60)) out.add("snapshot.yml");

  if (MORNING_SYNC_UTC_HOURS.includes(now.getUTCHours()) && minute >= MORNING_SYNC_MINUTE && minute < MORNING_SYNC_MINUTE + RUN_MINUTES) {
    out.add("morning-sync.yml");
  }
  return [...out];
}

async function upcomingStarts(env) {
  const base = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
  const now = new Date();
  const until = new Date(now.getTime() + 14 * 3600_000);
  const res = await fetch(
    `${base}/rest/v1/games?select=start_utc&start_utc=gt.${now.toISOString()}&start_utc=lt.${until.toISOString()}`,
    { headers: { apikey: env.SUPABASE_SECRET_KEY } },
  );
  if (!res.ok) throw new Error(`Supabase games: ${res.status}`);
  return (await res.json()).map((g) => new Date(g.start_utc));
}

function github(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "nba-live-worker",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

/** Whether the token is set and GitHub accepts it for this repository's Actions ("ok", "missing" or "rejected <status>"). */
export async function tokenStatus(env) {
  if (!env.GITHUB_DISPATCH_TOKEN) return "missing";
  const res = await github(env, "actions/workflows/snapshot.yml");
  return res.ok ? "ok" : `rejected ${res.status}`;
}

/** One scheduler run. */
export async function dispatch(env, log = console.log, now = new Date()) {
  if (!env.GITHUB_DISPATCH_TOKEN) {
    log("GITHUB_DISPATCH_TOKEN is not set; dispatching nothing.");
    return;
  }
  let starts = [];
  try {
    starts = await upcomingStarts(env);
  } catch (err) {
    log(`could not read tip-off times: ${err instanceof Error ? err.message : String(err)}`);
  }
  for (const workflow of plan(now, starts)) {
    const res = await github(env, `actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: "main" }),
    });
    log(`dispatch ${workflow}: ${res.status}`);
  }
}
