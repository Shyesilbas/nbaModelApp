// Supabase settle job, run by its own cron trigger (wrangler.toml, 2 minutes after each 5-minute mark). It was a
// GitHub Actions job (scripts/ops/settle_supabase.py, kept for manual runs); both follow the same rules:
//
// 1. Results: games started 2h15m to 3 days ago without a winner get ESPN's final score and winner in
//    `games` (balances are computed from it, so this is the payout). A game ESPN marks postponed or
//    cancelled has its picks, handicap picks, draft lineup rows and stat picks deleted (stakes come back).
// 2. Draft and stat pick lines, once per game: a finished game (winner stored, started in the last
//    3 days) that has a drafted or stat-picked player and no final lines yet gets each pool player's
//    ESPN fantasy points, points, rebounds, assists and threes in `draft_scores`, marked final. Live
//    points during a game are not stored: the pages compute them from the push hub's box scores
//    (docs/live_data_flow.md), so a run reads no box score while games are on.
// 3. Prizes: `settle_draft_prizes()` and `settle_stat_picks()` pay finished days.
//
// The free plan allows about 10 ms of CPU per run. A game summary is about 460 KB, so only its
// leading "boxscore" object (about 26 KB) is parsed, and at most MAX_BOX_SCORES games are read per
// run; with more games on, consecutive runs take turns. Needs the secret SUPABASE_SECRET_KEY.

const DEFAULT_SUPABASE_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
// ESPN abbreviations that differ from the NBA ones (same table as src/ingestion/espn_games_fetcher.py).
const ESPN_ABBR = { NY: "NYK", SA: "SAS", GS: "GSW", NO: "NOP", UTAH: "UTA", WSH: "WAS" };
const VOID_STATUSES = new Set(["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED"]);
const MAX_BOX_SCORES = 6;
const RUN_MINUTES = 5;
// No NBA game is over sooner, so younger games are not looked up: the scoreboard (about 150 KB of
// JSON) is then not parsed in the first hours of a game night, which keeps a run inside the CPU limit.
const RESULT_AFTER_MINUTES = 135;

const nbaAbbr = (abbr) => ESPN_ABBR[abbr] ?? abbr;

function supabase(env) {
  const base = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
  const key = env.SUPABASE_SECRET_KEY;
  return async (path, { method = "GET", body, prefer = "return=minimal" } = {}) => {
    const res = await fetch(`${base}/rest/v1/${path}`, {
      method,
      // Only `apikey`, like settle_supabase.py: sb_secret_ keys are not JWTs, so no Bearer header.
      headers: { apikey: key, "Content-Type": "application/json", Prefer: prefer },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Supabase ${method} ${path.split("?")[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
}

/** One scoreboard request per US date and run. */
function scoreboards() {
  const cache = new Map();
  return (day) => {
    if (!cache.has(day)) {
      cache.set(
        day,
        fetch(`${ESPN}/scoreboard?dates=${day.replaceAll("-", "")}`).then((r) => {
          if (!r.ok) throw new Error(`ESPN scoreboard ${day}: ${r.status}`);
          return r.json();
        }),
      );
    }
    return cache.get(day);
  };
}

/** Events of a scoreboard as {id, home, away, homeScore, awayScore, statusName, completed}. */
export function events(board) {
  return (board.events ?? []).map((ev) => {
    const comp = (ev.competitions ?? [{}])[0];
    const status = (comp.status ?? ev.status ?? {}).type ?? {};
    const sides = {};
    for (const t of comp.competitors ?? []) {
      sides[t.homeAway] = { abbr: nbaAbbr(t.team?.abbreviation ?? ""), score: Math.trunc(Number(t.score ?? 0)) || 0 };
    }
    return {
      id: ev.id,
      home: sides.home?.abbr,
      away: sides.away?.abbr,
      homeScore: sides.home?.score ?? 0,
      awayScore: sides.away?.score ?? 0,
      statusName: status.name,
      completed: Boolean(status.completed) && status.name === "STATUS_FINAL",
    };
  });
}

export function normName(name) {
  return name
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/g, "")
    .toLowerCase()
    .replaceAll("-", " ")
    .replace(/[^a-z ]/g, "")
    .split(/\s+/)
    .filter((w) => w && !["jr", "sr", "ii", "iii", "iv"].includes(w))
    .join(" ");
}

/** NBA id of the pool player on `team` called `name`: exact normalized name, else a unique same last name and first initial. */
export function matchPlayer(pool, team, name) {
  const mine = pool.filter((p) => p.team === team);
  const n = normName(name);
  const exact = mine.find((p) => p.norm === n);
  if (exact) return exact.player_id;
  const parts = n.split(" ");
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  const cands = mine.filter((p) => p.norm.split(" ").slice(-1)[0] === last && p.norm[0] === n[0]);
  return cands.length === 1 ? cands[0].player_id : null;
}

const split = (v) => {
  const [m, a] = String(v ?? "0-0").split("-");
  const made = Number(m || 0);
  const att = Number(a || 0);
  return [Number.isFinite(made) ? made : 0, Number.isFinite(att) ? att : 0];
};

/** ESPN standard fantasy points and the four stat pick values from one box score line (null when he did not play). */
export function lineOf(names, stats) {
  if (!stats || stats.length === 0) return null;
  const s = Object.fromEntries(names.map((n, i) => [n, stats[i]]));
  const num = (k) => (/^\d+(\.\d+)?$/.test(String(s[k] ?? "0").replace(/^[+-]/, "")) ? Number(s[k] ?? 0) : 0);
  const whole = (k) => {
    const v = Number(s[k] ?? 0);
    return Number.isFinite(v) ? Math.trunc(v) : 0;
  };
  const [fgm, fga] = split(s.FG);
  const [fg3m] = split(s["3PT"]);
  const [ftm, fta] = split(s.FT);
  const fp =
    num("PTS") + fg3m + 2 * fgm - fga + ftm - fta + num("REB") + 2 * num("AST") + 4 * num("STL") + 4 * num("BLK") - 2 * num("TO");
  return { fp: Math.round(fp * 10) / 10, pts: whole("PTS"), reb: whole("REB"), ast: whole("AST"), fg3m: Math.trunc(fg3m) };
}

/** The summary's leading "boxscore" object, without parsing the rest (plays, news, odds). */
export function boxscoreOf(text) {
  const start = text.indexOf('"boxscore":');
  const end = text.indexOf(',"format":');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start + '"boxscore":'.length, end));
    } catch {
      // Layout changed: fall back to the whole document.
    }
  }
  return JSON.parse(text).boxscore ?? {};
}

/** Rows for draft_scores from one game's box score. */
export function rowsFromBox(box, game, pool, completed, now) {
  const rows = [];
  for (const teamBox of box.players ?? []) {
    const team = nbaAbbr(teamBox.team?.abbreviation ?? "");
    const block = (teamBox.statistics ?? [])[0];
    if (!block) continue;
    const names = block.names ?? block.labels ?? [];
    for (const a of block.athletes ?? []) {
      const pid = matchPlayer(pool, team, a.athlete?.displayName ?? "");
      const line = lineOf(names, a.stats ?? []);
      if (pid != null && line) rows.push({ game_id: game.game_id, player_id: pid, ...line, final: completed, updated_at: now });
    }
  }
  return rows;
}

const inList = (ids) => `in.(${ids.map(encodeURIComponent).join(",")})`;

async function scoreLines(db, board, log) {
  const now = new Date();
  const games =
    (await db(
      `games?select=game_id,game_date,home,away&winner=not.is.null&start_utc=lt.${now.toISOString()}&start_utc=gt.${new Date(now - 3 * 86400_000).toISOString()}`,
    )) ?? [];
  if (games.length === 0) return;
  const ids = games.map((g) => g.game_id);
  const [entries, stat, finals] = await Promise.all([
    db(`draft_entries?select=game_id&game_id=${inList(ids)}`),
    db(`stat_picks?select=game_id&game_id=${inList(ids)}`),
    db(`draft_scores?select=game_id&final=is.true&game_id=${inList(ids)}`),
  ]);
  const picked = new Set([...(entries ?? []), ...(stat ?? [])].map((r) => r.game_id));
  const done = new Set((finals ?? []).map((r) => r.game_id));
  const todo = games.filter((g) => picked.has(g.game_id) && !done.has(g.game_id)).sort((a, b) => a.game_id.localeCompare(b.game_id));
  if (todo.length === 0) return;
  // Take turns when more games are on than one run may read.
  const chunks = Math.ceil(todo.length / MAX_BOX_SCORES);
  const turn = Math.floor(Date.now() / (RUN_MINUTES * 60_000)) % chunks;
  const batch = todo.slice(turn * MAX_BOX_SCORES, (turn + 1) * MAX_BOX_SCORES);

  const poolRows = (await db(`draft_pool?select=player_id,name,team,game_id&game_id=${inList(batch.map((g) => g.game_id))}`)) ?? [];
  const pool = poolRows.map((p) => ({ ...p, norm: normName(p.name) }));
  const stamp = new Date().toISOString();
  const rows = [];
  await Promise.all(
    batch.map(async (g) => {
      const ev = events(await board(g.game_date)).find((e) => e.home === g.home && e.away === g.away);
      // Only ESPN's final box score is stored; a game it does not show as final yet waits for the next run.
      if (!ev?.completed) return;
      const res = await fetch(`${ESPN}/summary?event=${ev.id}`);
      if (!res.ok) return log(`summary ${g.game_id}: ${res.status}`);
      const gameRows = rowsFromBox(boxscoreOf(await res.text()), g, pool.filter((p) => p.game_id === g.game_id), ev.completed, stamp);
      rows.push(...gameRows);
      log(`lines ${g.game_id} ${g.away} @ ${g.home}: ${gameRows.length} players (final)`);
    }),
  );
  if (rows.length > 0) {
    await db("draft_scores?on_conflict=game_id,player_id", { method: "POST", body: rows, prefer: "resolution=merge-duplicates,return=minimal" });
  }
}

async function voidGame(db, g, log) {
  const gid = encodeURIComponent(g.game_id);
  const [picks, spread, slipLegs, entries, stat] = await Promise.all([
    db(`picks?select=user_id&game_id=eq.${gid}`),
    db(`spread_picks?select=user_id&game_id=eq.${gid}`),
    db(`slip_legs?select=slip_id&game_id=eq.${gid}&voided=is.false`).catch(() => []),
    db(`draft_entries?select=user_id&game_id=eq.${gid}`),
    db(`stat_picks?select=user_id&game_id=eq.${gid}`),
  ]);
  log(`${g.game_id} ${g.away} @ ${g.home}: postponed, refund ${picks.length} picks and ${spread.length} handicap picks, void ${slipLegs.length} slip legs, free ${entries.length} lineup slots and ${stat.length} stat picks`);
  if (picks.length) await db(`picks?game_id=eq.${gid}`, { method: "DELETE" });
  if (spread.length) await db(`spread_picks?game_id=eq.${gid}`, { method: "DELETE" });
  if (slipLegs.length) await db(`slip_legs?game_id=eq.${gid}&voided=is.false`, { method: "PATCH", body: { voided: true } });
  if (entries.length) await db(`draft_entries?game_id=eq.${gid}`, { method: "DELETE" });
  if (stat.length) await db(`stat_picks?game_id=eq.${gid}`, { method: "DELETE" });
}

async function settleResults(db, board, log) {
  const now = new Date();
  const games =
    (await db(
      `games?select=game_id,game_date,home,away&winner=is.null&start_utc=lt.${new Date(now - RESULT_AFTER_MINUTES * 60_000).toISOString()}&start_utc=gt.${new Date(now - 3 * 86400_000).toISOString()}`,
    )) ?? [];
  if (games.length === 0) return;
  let settled = 0;
  for (const day of [...new Set(games.map((g) => g.game_date))].sort()) {
    const evs = events(await board(day));
    for (const g of games.filter((x) => x.game_date === day)) {
      const ev = evs.find((e) => e.home === g.home && e.away === g.away);
      if (!ev) continue;
      if (VOID_STATUSES.has(ev.statusName)) {
        await voidGame(db, g, log);
        continue;
      }
      if (!ev.completed || ev.homeScore === ev.awayScore) continue;
      const winner = ev.homeScore > ev.awayScore ? g.home : g.away;
      await db(`games?game_id=eq.${encodeURIComponent(g.game_id)}`, {
        method: "PATCH",
        body: { home_score: ev.homeScore, away_score: ev.awayScore, winner, status: "Final", updated_at: new Date().toISOString() },
      });
      log(`${g.game_id} ${g.away} @ ${g.home}: ${ev.awayScore}-${ev.homeScore}, ${winner}`);
      settled += 1;
    }
  }
  log(`${settled} of ${games.length} waiting games settled`);
}

/** Whether the secret is set and Supabase accepts it ("ok", "missing" or "rejected <status>"); never shows the key. */
export async function keyStatus(env) {
  if (!env.SUPABASE_SECRET_KEY) return "missing";
  const base = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
  // Only the secret key may update games (others get 401); the filter matches no row, so nothing changes.
  const res = await fetch(`${base}/rest/v1/games?game_id=eq.status-check`, {
    method: "PATCH",
    headers: { apikey: env.SUPABASE_SECRET_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ status: "Final" }),
  });
  return res.ok ? "ok" : `rejected ${res.status}`;
}

/** One settle run. Each step's failure is logged and does not stop the next one. */
export async function settle(env, log = console.log) {
  if (!env.SUPABASE_SECRET_KEY) {
    log("SUPABASE_SECRET_KEY is not set; skipping.");
    return;
  }
  const db = supabase(env);
  const board = scoreboards();
  const steps = [
    ["results", () => settleResults(db, board, log)],
    ["lines", () => scoreLines(db, board, log)],
    ["draft prizes", async () => log(`draft prizes: ${await db("rpc/settle_draft_prizes", { method: "POST", body: {}, prefer: "return=representation" })}`)],
    ["stat picks", async () => log(`stat pick results: ${await db("rpc/settle_stat_picks", { method: "POST", body: {}, prefer: "return=representation" })}`)],
  ];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (err) {
      log(`could not run ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
