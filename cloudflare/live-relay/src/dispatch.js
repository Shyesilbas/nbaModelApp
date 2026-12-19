// GitHub Actions scheduler, run by the Worker's cron trigger every 5 minutes. GitHub drops most of its
// own scheduled runs, and an outside cron dispatching snapshot.yml every 10 minutes around the clock
// spent about 300 Actions minutes a day on runs with nothing to do. The Worker knows each game's
// tip-off (Supabase `games.start_utc`), so it starts the workflows only when there is work:
//
// - snapshot.yml when a game tips off in 25 to 30 minutes (freezes it with the newest injury report)
//   and again in 10 to 15 minutes, a second chance if the report was missing or a run failed. The
//   second run starts only for a game the ledger does not hold yet: frozenGameIds() reads the diffs of
//   the last ledger commits, so a game frozen on time costs no second run (each run is billed at least
//   a minute). If GitHub cannot be read the run starts anyway.
// - snapshot.yml every 15 minutes (5 to 10 minutes past :00, :15, :30 and :45, once the official
//   report republished on the quarter hour is up) from 15:00 UTC until the last tip-off of a game day,
//   so the site follows injury status changes as they are filed. The repository is public, so Actions
//   minutes are free; runs with an unchanged report refresh nothing (live_docs.py).
// - morning-sync.yml 30 to 35 minutes after the night's last game got its final score (settle.js writes
//   `winner` and `updated_at`), so results, the paper ledger grades and the site follow within the hour
//   instead of waiting for the morning; ESPN's box scores are complete by then. The night counts as
//   done when every game that started in the last 16 hours has a winner and none starts in the next 8.
// - morning-sync.yml at 07:45 UTC as a fallback (postponed game without a winner, a missed run, a day
//   without games; the site still needs its daily rebuild). A no-op when nothing is missing.
//
// Needs the secret GITHUB_DISPATCH_TOKEN: a fine-grained token for this repository with
// "Actions: Read and write". Without it each run logs that and dispatches nothing.

const REPO = "Shyesilbas/nbaModelApp";
const DEFAULT_SUPABASE_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co";
const RUN_MINUTES = 5;
// The official injury report is republished every 15 minutes and posted a few minutes later.
const REPORT_EVERY_MINUTES = 15;
const REPORT_POSTED_AFTER_MINUTES = 5;
const FIRST_WINDOW = [25, 30];
const SECOND_WINDOW = [10, 15];
// Ledger commits are looked up this far back: the first window's run starts 30 minutes before the
// second window ends, and a run that waited in the queue may commit a few minutes later.
const LEDGER_LOOKBACK_MINUTES = 45;
const LEDGER_DIR = "data/predictions";
const MAX_LEDGER_COMMITS = 6;
const DAYTIME_FROM_UTC_HOUR = 15;
const DAYTIME_UNTIL_UTC_HOUR = 5;
const MORNING_SYNC_UTC_HOUR = 7;
const MORNING_SYNC_MINUTE = 45;
const AFTER_LAST_FINAL = [30, 35];
const NIGHT_BACK_HOURS = 16;
const NIGHT_AHEAD_HOURS = 8;

/** Whether `now` is 30 to 35 minutes after the night's last final score. `recent`: games that started
 *  in the last 16 hours as {winner, updated: Date}; `ahead`: minutes to each upcoming tip-off. */
export function nightJustFinished(now, recent, ahead) {
  if (recent.length === 0 || recent.some((g) => !g.winner)) return false;
  if (ahead.some((m) => m > 0 && m < NIGHT_AHEAD_HOURS * 60)) return false;
  const since = (now - Math.max(...recent.map((g) => g.updated))) / 60_000;
  return since >= AFTER_LAST_FINAL[0] && since < AFTER_LAST_FINAL[1];
}

const inWindow = ([lo, hi], m) => m > lo && m <= hi;

/** Upcoming games whose second-chance window is now: the ones whose frozen state decides that run. */
export function secondWindowGames(now, games) {
  return games.filter((g) => g.start > now && inWindow(SECOND_WINDOW, (g.start - now) / 60_000));
}

/**
 * Workflows to start at `now`. `games`: {id, start, winner, updated} (Dates) from 16 hours back to 14
 * ahead. `frozen`: ids of games already in the ledger (a Set), or null when that is unknown, which
 * starts every second-window run. Pure, for tests.
 */
export function plan(now, games, frozen = null) {
  const out = new Set();
  const upcoming = games.filter((g) => g.start > now).map((g) => ({ id: g.id, mins: (g.start - now) / 60_000 }));
  const ahead = upcoming.map((g) => g.mins);
  const recent = games.filter((g) => g.start <= now && now - g.start < NIGHT_BACK_HOURS * 3600_000);
  // (lo, hi]: with runs every 5 minutes each game falls in each window exactly once.
  if (upcoming.some((g) => inWindow(FIRST_WINDOW, g.mins))) out.add("snapshot.yml");
  if (upcoming.some((g) => inWindow(SECOND_WINDOW, g.mins) && !(frozen && frozen.has(g.id)))) out.add("snapshot.yml");

  const minute = now.getUTCMinutes();
  const hour = now.getUTCHours();
  const sinceReport = minute % REPORT_EVERY_MINUTES;
  const newReportUp = sinceReport >= REPORT_POSTED_AFTER_MINUTES && sinceReport < REPORT_POSTED_AFTER_MINUTES + RUN_MINUTES;
  // US game day in UTC: 15:00 to 04:59 next morning; only while a tip-off is still ahead.
  const gameHours = hour >= DAYTIME_FROM_UTC_HOUR || hour < DAYTIME_UNTIL_UTC_HOUR;
  if (newReportUp && gameHours && ahead.some((m) => m > 0 && m < 14 * 60)) out.add("snapshot.yml");

  if (hour === MORNING_SYNC_UTC_HOUR && minute >= MORNING_SYNC_MINUTE && minute < MORNING_SYNC_MINUTE + RUN_MINUTES) {
    out.add("morning-sync.yml");
  }
  if (nightJustFinished(now, recent, ahead)) out.add("morning-sync.yml");
  return [...out];
}

async function gamesAround(env, now) {
  const base = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
  const from = new Date(now.getTime() - NIGHT_BACK_HOURS * 3600_000);
  const until = new Date(now.getTime() + 14 * 3600_000);
  const res = await fetch(
    `${base}/rest/v1/games?select=game_id,start_utc,winner,updated_at&start_utc=gt.${from.toISOString()}&start_utc=lt.${until.toISOString()}`,
    { headers: { apikey: env.SUPABASE_SECRET_KEY } },
  );
  if (!res.ok) throw new Error(`Supabase games: ${res.status}`);
  return (await res.json()).map((g) => ({
    id: g.game_id,
    start: new Date(g.start_utc),
    winner: g.winner,
    updated: new Date(g.updated_at),
  }));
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

/**
 * Ids of the games among `ids` that the last ledger commits added (the paper ledger lives in
 * LEDGER_DIR, one JSON line per game with `"game_id": "<id>"`). Reads only the diffs of commits from
 * the last LEDGER_LOOKBACK_MINUTES, a few lines each, never the 1 MB ledger itself. Throws when GitHub
 * cannot be read. A private repository needs "Contents: Read" on the token for this.
 */
export async function frozenGameIds(env, now, ids) {
  const since = new Date(now.getTime() - LEDGER_LOOKBACK_MINUTES * 60_000).toISOString();
  const res = await github(env, `commits?path=${LEDGER_DIR}&since=${since}&per_page=${MAX_LEDGER_COMMITS}`);
  if (!res.ok) throw new Error(`GitHub commits: ${res.status}`);
  const found = new Set();
  for (const { sha } of await res.json()) {
    const one = await github(env, `commits/${sha}`);
    if (!one.ok) throw new Error(`GitHub commit ${sha.slice(0, 7)}: ${one.status}`);
    for (const file of (await one.json()).files ?? []) {
      if (!file.filename.includes("paper_ledger_") || !file.patch) continue;
      for (const id of ids) if (file.patch.includes(`+{"game_id": "${id}"`)) found.add(id);
    }
  }
  return found;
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
  let games = [];
  try {
    games = await gamesAround(env, now);
  } catch (err) {
    log(`could not read tip-off times: ${err instanceof Error ? err.message : String(err)}`);
  }
  // Only when a game is in its second window: one or two small GitHub reads a few times a night.
  let frozen = null;
  const second = secondWindowGames(now, games);
  if (second.length > 0) {
    try {
      frozen = await frozenGameIds(env, now, second.map((g) => g.id));
      log(`second window: ${second.length} game(s), ${frozen.size} already frozen`);
    } catch (err) {
      log(`could not read the ledger commits, starting the second run: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const workflow of plan(now, games, frozen)) {
    const send = () =>
      github(env, `actions/workflows/${workflow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
    let res = await send();
    // GitHub's API answers 5xx now and then; one retry after a short pause.
    if (res.status >= 500) {
      await new Promise((r) => setTimeout(r, 3000));
      res = await send();
    }
    log(`dispatch ${workflow}: ${res.status}`);
  }
}
