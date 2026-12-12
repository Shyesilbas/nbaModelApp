/**
 * Client for ESPN's live NBA feed (scoreboard and game summary), normalized for the fixture list and
 * the game detail. ESPN refuses browsers, so the requests go through our Cloudflare Worker
 * (`cloudflare/live-relay/`), which fetches ESPN server side and adds CORS. `VITE_LIVE_BASE_URL`
 * points it elsewhere at build time; on localhost the Mock Live page can switch the fixture list to
 * the local replay mock (`scripts/ops/mock_live_espn.py`) for the current browser tab.
 */
import { STATIC_DATA } from "../lib/staticData";

export const RELAY_BASE = "https://nba-live.shyesilbas.workers.dev";
const BUILD_BASE = (import.meta.env.VITE_LIVE_BASE_URL || RELAY_BASE).replace(/\/$/, "");
/** The replay mock started by `scripts/start_all.sh`. */
export const MOCK_BASE = "http://127.0.0.1:8010";
/** The app runs on this machine (not the public static site): local test tools are shown. */
export const LOCAL_DEV =
  !STATIC_DATA && typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const MOCK_FLAG = "nba-live-mock";

/** Whether the fixture list reads the replay mock instead of the relay (localhost, this tab only). */
export function fixtureMockOn(): boolean {
  return LOCAL_DEV && sessionStorage.getItem(MOCK_FLAG) === "1";
}

export function setFixtureMock(on: boolean): void {
  if (on) sessionStorage.setItem(MOCK_FLAG, "1");
  else sessionStorage.removeItem(MOCK_FLAG);
}

/** Feed address the fixture list and game detail use right now. */
export function liveBase(): string {
  return fixtureMockOn() ? MOCK_BASE : BUILD_BASE;
}

export const isMockBase = (base: string) => base !== RELAY_BASE;

const ESPN_ABBR: Record<string, string> = { NY: "NYK", SA: "SAS", GS: "GSW", NO: "NOP", UTAH: "UTA", WSH: "WAS" };
const normalizeAbbr = (abbr: string) => ESPN_ABBR[abbr.toUpperCase()] ?? abbr.toUpperCase();

export type LiveState = "pre" | "in" | "post";

export interface LiveStatus {
  state: LiveState;
  period: number;
  clock: string;
  halftime: boolean;
  endOfPeriod: boolean;
}

export interface LiveTeam {
  id: string;
  abbr: string;
  name: string;
  score: number;
  lines: number[];
  record: string | null;
}

export interface LivePlay {
  id: string;
  sequence: number;
  period: number;
  clock: string;
  /** Seconds of game time elapsed at this play (12-minute quarters, 5-minute overtimes). */
  elapsed: number;
  type: string;
  text: string;
  teamId: string | null;
  scoring: boolean;
  shooting: boolean;
  points: number;
  pointsAttempted: number;
  homeScore: number;
  awayScore: number;
  athleteIds: string[];
  /** Shot distance in feet, when ESPN's text gives one ("makes 19-foot ..."). */
  distance: number | null;
  /** Court coordinate in feet (x: 0..50 across court width, y: distance from hoop). */
  coordinate: { x: number; y: number } | null;
}

export interface LiveAthlete {
  id: string;
  name: string;
  shortName: string;
  teamId: string;
  starter: boolean;
  /** On the floor right now (ESPN "active"); ESPN keeps the last five set after the final buzzer. */
  onCourt: boolean;
  jersey: string | null;
  headshot: string | null;
  /** ESPN box score line by column name (MIN, PTS, FG "5-9", 3PT, FT, REB, ...); null when ESPN sends none. */
  stats: Record<string, string> | null;
}

export interface LiveGame {
  id: string;
  date: string | null;
  home: LiveTeam;
  away: LiveTeam;
  status: LiveStatus;
}

/** Key that ties an ESPN game to a schedule row. */
export const matchupKey = (away: string | null | undefined, home: string | null | undefined) =>
  `${normalizeAbbr(String(away ?? ""))}@${normalizeAbbr(String(home ?? ""))}`;

/**
 * The live game to show instead of the stored row: while ESPN says it is on, and after the final
 * whistle until the morning sync has stored the result.
 */
export function liveOverlay(storeCompleted: boolean, live: LiveGame | null | undefined): LiveGame | null {
  if (!live) return null;
  if (live.status.state === "in") return live;
  if (live.status.state === "post" && !storeCompleted) return live;
  return null;
}

export interface LiveGameDetail extends LiveGame {
  plays: LivePlay[];
  /** ESPN's own win probability for the home team, one point per play that has one. */
  winProbability: { playId: string; home: number }[];
  athletes: Record<string, LiveAthlete>;
  /** ESPN team totals by team id (fieldGoalsMade-fieldGoalsAttempted, totalRebounds, ...); empty when none. */
  teamStats: Record<string, Record<string, string>>;
}

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function getJson(url: string, signal?: AbortSignal): Promise<Json> {
  const res = await fetch(url, { cache: "no-store", signal });
  if (!res.ok) throw new Error(`Live feed answered ${res.status}`);
  return res.json();
}

export const clockSeconds = (clock: string): number => {
  const [m, s] = clock.includes(":") ? clock.split(":") : ["0", clock];
  return Number(m) * 60 + Number(s || 0);
};

export const periodLength = (period: number) => (period <= 4 ? 720 : 300);

export const periodStart = (period: number) =>
  period <= 4 ? (period - 1) * 720 : 4 * 720 + (period - 5) * 300;

function normalizeStatus(raw: Json | undefined): LiveStatus {
  const type = raw?.type ?? {};
  const name = String(type.name ?? "");
  return {
    state: (type.state as LiveState) ?? "pre",
    period: Number(raw?.period ?? 0),
    clock: String(raw?.displayClock ?? ""),
    halftime: name === "STATUS_HALFTIME",
    endOfPeriod: name === "STATUS_END_PERIOD",
  };
}

function normalizeTeam(raw: Json): LiveTeam {
  const team = raw.team ?? {};
  // Regular-season games carry a list of records; playoff summaries may send a plain string or object.
  const records = raw.record ?? raw.records;
  const record = Array.isArray(records)
    ? records.find((r: Json) => r?.type === "total")
    : typeof records === "string"
      ? { summary: records }
      : records && typeof records === "object" ? records : undefined;
  return {
    id: String(raw.id ?? team.id),
    abbr: normalizeAbbr(String(team.abbreviation ?? "")),
    name: String(team.displayName ?? team.abbreviation ?? ""),
    score: Number(raw.score ?? 0),
    lines: (raw.linescores ?? []).map((l: Json) => Number(l.displayValue ?? l.value ?? 0)),
    record: record?.summary ?? null,
  };
}

function normalizeCompetition(id: string, comp: Json, fallbackStatus?: Json): LiveGame {
  const teams = (comp.competitors ?? []) as Json[];
  const home = teams.find((t) => t.homeAway === "home") ?? teams[0];
  const away = teams.find((t) => t.homeAway === "away") ?? teams[1];
  return {
    id,
    date: comp.date ?? null,
    home: normalizeTeam(home),
    away: normalizeTeam(away),
    status: normalizeStatus(comp.status ?? fallbackStatus),
  };
}

/** Games of one US calendar day (`YYYY-MM-DD`, the same day the schedule uses). */
export async function fetchLiveScoreboard(date: string, signal?: AbortSignal, base = liveBase()): Promise<LiveGame[]> {
  const body = await getJson(`${base}/espn/scoreboard?dates=${date.replace(/-/g, "")}`, signal);
  return parseScoreboard(body);
}

/** ESPN scoreboard (or the push hub's trimmed copy of it, same shape) into the list's games. */
export function parseScoreboard(body: Json): LiveGame[] {
  return ((body.events ?? []) as Json[]).map((e) =>
    normalizeCompetition(String(e.id), (e.competitions ?? [])[0] ?? {}, e.status),
  );
}

/** Local replay mock only: start the game again from tip-off. */
export async function restartMockReplay(base = liveBase()): Promise<void> {
  const res = await fetch(`${base}/mock/restart`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Mock answered ${res.status}`);
}

export interface MockState {
  speed: number;
  paused: boolean;
}

/** Local replay mock only: read or change the replay clock. */
export async function mockControl(
  action: "state" | "pause" | "resume" | "restart" | "speed",
  speed?: number,
  base = MOCK_BASE,
): Promise<MockState> {
  const query = action === "speed" ? `?x=${speed}` : "";
  const res = await fetch(`${base}/mock/${action}${query}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Mock answered ${res.status}`);
  return res.json();
}

/** Local replay mock only: switch to another random finished game. */
export async function newMockGame(base = MOCK_BASE): Promise<void> {
  const res = await fetch(`${base}/mock/new`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Mock answered ${res.status}`);
}

export async function fetchLiveGame(eventId: string, signal?: AbortSignal, base = liveBase()): Promise<LiveGameDetail> {
  const body = await getJson(`${base}/espn/summary?event=${encodeURIComponent(eventId)}`, signal);
  return parseLiveGame(eventId, body);
}

/** ESPN game summary (or the push hub's trimmed copy: header, boxscore, plays, winprobability). */
export function parseLiveGame(eventId: string, body: Json): LiveGameDetail {
  const comp = (body.header?.competitions ?? [])[0];
  if (!comp) throw new Error("Live feed has no game header");
  const game = normalizeCompetition(eventId, comp);

  const athletes: Record<string, LiveAthlete> = {};
  for (const group of (body.boxscore?.players ?? []) as Json[]) {
    const teamId = String(group.team?.id ?? "");
    for (const stats of group.statistics ?? []) {
      const names: string[] = stats.names ?? stats.labels ?? [];
      for (const row of stats.athletes ?? []) {
        const a = row.athlete ?? {};
        if (!a.id || athletes[a.id]) continue;
        const values: string[] = row.stats ?? [];
        athletes[a.id] = {
          id: String(a.id),
          name: String(a.displayName ?? ""),
          shortName: String(a.shortName ?? a.displayName ?? ""),
          teamId,
          starter: Boolean(row.starter),
          onCourt: row.active === true,
          jersey: a.jersey ? String(a.jersey) : null,
          headshot: a.headshot?.href ? String(a.headshot.href) : null,
          stats: values.length > 0 && names.length === values.length
            ? Object.fromEntries(names.map((n, i) => [n, String(values[i])]))
            : null,
        };
      }
    }
  }

  const teamStats: Record<string, Record<string, string>> = {};
  for (const team of (body.boxscore?.teams ?? []) as Json[]) {
    const list = (team.statistics ?? []) as Json[];
    if (list.length === 0) continue;
    teamStats[String(team.team?.id ?? "")] = Object.fromEntries(list.map((x) => [String(x.name), String(x.displayValue)]));
  }

  const plays: LivePlay[] = ((body.plays ?? []) as Json[]).map((p) => {
    const period = Number(p.period?.number ?? 1);
    const clock = String(p.clock?.displayValue ?? "0:00");
    return {
      id: String(p.id),
      sequence: Number(p.sequenceNumber ?? 0),
      period,
      clock,
      elapsed: periodStart(period) + periodLength(period) - clockSeconds(clock),
      type: String(p.type?.text ?? "").replace(/\s+/g, " ").trim(),
      text: String(p.text ?? ""),
      teamId: p.team?.id ? String(p.team.id) : null,
      scoring: Boolean(p.scoringPlay),
      shooting: Boolean(p.shootingPlay),
      points: Number(p.scoreValue ?? 0),
      pointsAttempted: Number(p.pointsAttempted ?? 0),
      homeScore: Number(p.homeScore ?? 0),
      awayScore: Number(p.awayScore ?? 0),
      athleteIds: ((p.participants ?? []) as Json[]).map((x) => String(x.athlete?.id ?? "")).filter(Boolean),
      distance: (() => {
        const m = String(p.text ?? "").match(/(\d+)-foot/);
        return m ? Number(m[1]) : null;
      })(),
      coordinate: (() => {
        const x = Number(p.coordinate?.x);
        const y = Number(p.coordinate?.y);
        if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 50 && y >= -6 && y <= 94) {
          return { x, y };
        }
        return null;
      })(),
    };
  });

  const winProbability = ((body.winprobability ?? []) as Json[])
    .filter((w) => w.playId != null && w.homeWinPercentage != null)
    .map((w) => ({ playId: String(w.playId), home: Number(w.homeWinPercentage) }));

  return { ...game, plays, winProbability, athletes, teamStats };
}
