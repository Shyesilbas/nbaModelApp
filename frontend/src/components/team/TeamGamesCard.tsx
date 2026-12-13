import { Calendar } from "lucide-react";
import { Card } from "../common";
import TeamLogo from "../TeamLogo";
import { TEAM_NAME_BY_ABBR, getTeamShortName } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { TR_TZ } from "../../lib/dates";

interface Props {
  team: string;
  upcoming: GameFeedRow[];
  results: GameFeedRow[];
  tr: boolean;
  onSelectGame?: (gameId: string) => void;
}

interface Line {
  g: GameFeedRow;
  home: boolean;
  opp: string;
  /** Null until the game is final. */
  score: { mine: number; theirs: number; won: boolean } | null;
}

const oppName = (abbr: string) =>
  getTeamShortName(abbr, TEAM_NAME_BY_ABBR[abbr as keyof typeof TEAM_NAME_BY_ABBR] || abbr);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function toLine(g: GameFeedRow, team: string, final: boolean): Line {
  const home = g.HOME_TEAM_ABBREVIATION === team;
  const opp = (home ? g.AWAY_TEAM_ABBREVIATION : g.HOME_TEAM_ABBREVIATION) || "";
  if (!final) return { g, home, opp, score: null };
  const mine = Number(home ? g.HOME_SCORE : g.AWAY_SCORE) || 0;
  const theirs = Number(home ? g.AWAY_SCORE : g.HOME_SCORE) || 0;
  const won = g.WINNER_TEAM_ABBREVIATION ? g.WINNER_TEAM_ABBREVIATION === team : mine > theirs;
  return { g, home, opp, score: { mine, theirs, won } };
}

/** A team's season: full-width summary strip, then Upcoming (chronological) and Results (newest first). */
export default function TeamGamesCard({ team, upcoming, results, tr, onSelectGame }: Props) {
  const locale = tr ? "tr-TR" : "en-US";
  // GAME_DATE is the US (ET) game day, as on the fixtures page; tip-off is shown in Istanbul time.
  const at = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
  const clock = (utc?: string | null) =>
    utc ? new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TR_TZ }).format(new Date(utc)) : "";
  const num = (v: number | null) =>
    v == null ? "-" : v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const upcomingLines = upcoming
    .map((g) => toLine(g, team, false))
    .sort((a, b) => (a.g.GAME_DATE ?? "").localeCompare(b.g.GAME_DATE ?? ""));
  const resultLines = results
    .map((g) => toLine(g, team, true))
    .sort((a, b) => (b.g.GAME_DATE ?? "").localeCompare(a.g.GAME_DATE ?? ""));

  // Summary over regular-season results, newest first.
  const regular = resultLines.filter((l) => l.score && l.g.SEASON_TYPE === "Regular Season");
  const rec = (ls: Line[]) => `${ls.filter((l) => l.score?.won).length}-${ls.filter((l) => !l.score?.won).length}`;
  const first = regular[0]?.score;
  let streak = 0;
  for (const l of regular) {
    if (l.score?.won !== first?.won) break;
    streak += 1;
  }
  const margin = avg(regular.map((l) => (l.score ? l.score.mine - l.score.theirs : 0)));
  const winTone = (won: boolean) => (won ? "text-status-success-text" : "text-status-error-text");
  const summary: [string, string, string?][] = [
    [tr ? "Derece" : "Record", rec(regular)],
    [tr ? "Ev" : "Home", rec(regular.filter((l) => l.home))],
    [tr ? "Deplasman" : "Away", rec(regular.filter((l) => !l.home))],
    [tr ? "Son 10" : "Last 10", rec(regular.slice(0, 10))],
    [tr ? "Seri" : "Streak", first ? `${first.won ? (tr ? "G" : "W") : tr ? "M" : "L"}${streak}` : "-", first ? winTone(first.won) : undefined],
    [tr ? "Attığı" : "Scored", num(avg(regular.map((l) => l.score?.mine ?? 0)))],
    [tr ? "Yediği" : "Allowed", num(avg(regular.map((l) => l.score?.theirs ?? 0)))],
    [
      tr ? "Ort. fark" : "Avg margin",
      margin == null ? "-" : `${margin > 0 ? "+" : ""}${num(margin)}`,
      margin ? winTone(margin > 0) : undefined,
    ],
  ];

  const renderRow = ({ g, home, opp, score }: Line) => (
    <li key={g.GAME_ID}>
      <button
        type="button"
        onClick={() => onSelectGame?.(g.GAME_ID)}
        className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
      >
        <span className="w-20 shrink-0 tabular-nums text-text-secondary sm:w-24">
          {g.GAME_DATE && at(g.GAME_DATE, { day: "numeric", month: "short" })}
          {g.GAME_DATE && <span className="hidden text-text-tertiary sm:inline"> {at(g.GAME_DATE, { weekday: "short" })}</span>}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <TeamLogo abbr={opp} name={opp} size={22} className="shrink-0" />
          <span className="truncate font-medium text-text-primary">
            {home ? oppName(opp) : `@ ${oppName(opp)}`}
          </span>
          {g.SEASON_TYPE === "Pre Season" && (
            <span className="shrink-0 text-xs text-text-tertiary">{tr ? "Hazırlık" : "Preseason"}</span>
          )}
        </span>
        {score ? (
          <span className="ml-auto shrink-0 tabular-nums">
            <span className={`mr-2 text-xs font-semibold ${winTone(score.won)}`}>
              {score.won ? (tr ? "G" : "W") : tr ? "M" : "L"}
            </span>
            <span className="font-semibold text-text-primary">
              {score.mine}-{score.theirs}
            </span>
          </span>
        ) : (
          <span className="ml-auto shrink-0 tabular-nums text-text-secondary">{clock(g.GAME_START_UTC)}</span>
        )}
      </button>
    </li>
  );

  const hasUpcoming = upcomingLines.length > 0;
  const hasAny = hasUpcoming || resultLines.length > 0;

  return (
    <div className="space-y-4">
      {regular.length > 0 && (
        <Card padding="none">
          <dl className="grid grid-cols-4 gap-x-3 gap-y-3 px-4 py-3.5">
            {summary.map(([label, value, tone]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-text-tertiary">{label}</dt>
                <dd className={`text-sm font-semibold tabular-nums sm:text-base ${tone ?? "text-text-primary"}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      {!hasAny ? (
        <Card padding="none">
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <Calendar size={24} strokeWidth={1.5} className="text-text-muted" />
            <p className="text-xs text-text-secondary">{tr ? "Bu sezon maç yok." : "No games this season."}</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {hasUpcoming && (
            <Card padding="none" className="overflow-hidden">
              <div className="flex items-baseline justify-between border-b border-border-light px-4 py-3">
                <h2 className="text-sm font-semibold text-text-primary">
                  {tr ? "Yaklaşan maçlar" : "Upcoming games"}
                </h2>
                <span className="text-xs tabular-nums text-text-tertiary">{upcomingLines.length}</span>
              </div>
              <ul className="divide-y divide-border-light">{upcomingLines.map(renderRow)}</ul>
            </Card>
          )}

          <Card padding="none" className="overflow-hidden">
            <div className="flex items-baseline justify-between border-b border-border-light px-4 py-3">
              <h2 className="text-sm font-semibold text-text-primary">
                {tr ? "Oynanan maçlar" : "Results"}
              </h2>
              <span className="text-xs tabular-nums text-text-tertiary">{resultLines.length}</span>
            </div>
            {resultLines.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-text-secondary">
                {tr ? "Henüz oynanmış maç yok." : "No completed games yet."}
              </p>
            ) : (
              <ul className="divide-y divide-border-light">{resultLines.map(renderRow)}</ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
