import { Calendar } from "lucide-react";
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

  const upcomingLines = upcoming
    .map((g) => toLine(g, team, false))
    .sort((a, b) => (a.g.GAME_DATE ?? "").localeCompare(b.g.GAME_DATE ?? ""));
  const resultLines = results
    .map((g) => toLine(g, team, true))
    .sort((a, b) => (b.g.GAME_DATE ?? "").localeCompare(a.g.GAME_DATE ?? ""));

  const winTone = (won: boolean) => (won ? "text-status-success-text" : "text-status-error-text");

  const renderRow = ({ g, home, opp, score }: Line) => (
    <li key={g.GAME_ID}>
      <button
        type="button"
        onClick={() => onSelectGame?.(g.GAME_ID)}
        className="flex w-full cursor-pointer items-center gap-3 px-1 py-2.5 text-left text-sm transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
      >
        <span className="w-20 shrink-0 tabular-nums text-text-secondary sm:w-24">
          {g.GAME_DATE && at(g.GAME_DATE, { day: "numeric", month: "short" })}
          {g.GAME_DATE && <span className="hidden text-text-tertiary sm:inline"> {at(g.GAME_DATE, { weekday: "short" })}</span>}
        </span>
        <span className="flex w-36 shrink-0 items-center gap-2 sm:w-40">
          <TeamLogo abbr={opp} name={opp} size={22} className="shrink-0" />
          <span className="truncate font-medium text-text-primary">
            {home ? oppName(opp) : `@ ${oppName(opp)}`}
          </span>
        </span>
        {score ? (
          <span className="shrink-0 tabular-nums">
            <span className={`mr-1.5 text-xs font-semibold ${winTone(score.won)}`}>
              {score.won ? (tr ? "G" : "W") : tr ? "M" : "L"}
            </span>
            <span className="font-semibold text-text-primary">
              {score.mine}-{score.theirs}
            </span>
          </span>
        ) : (
          <span className="shrink-0 tabular-nums text-text-secondary">{clock(g.GAME_START_UTC)}</span>
        )}
        {g.SEASON_TYPE === "Pre Season" && (
          <span className="ml-auto shrink-0 text-xs text-text-tertiary">{tr ? "Hazırlık" : "Preseason"}</span>
        )}
      </button>
    </li>
  );

  const hasUpcoming = upcomingLines.length > 0;
  const hasAny = hasUpcoming || resultLines.length > 0;

  return (
    <div className="space-y-6">
      {!hasAny ? (
        <div className="flex flex-col items-center gap-2 border-t border-border-light px-4 py-10 text-center">
          <Calendar size={24} strokeWidth={1.5} className="text-text-muted" />
          <p className="text-xs text-text-secondary">{tr ? "Bu sezon maç yok." : "No games this season."}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {hasUpcoming && (
            <section className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">
                  {tr ? "Yaklaşan maçlar" : "Upcoming games"}
                </h2>
                <span className="text-xs tabular-nums text-text-tertiary">{upcomingLines.length}</span>
              </div>
              <ul className="max-h-72 divide-y divide-border-light overflow-y-auto border-t border-border-light">
                {upcomingLines.map(renderRow)}
              </ul>
            </section>
          )}

          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-text-primary">
                {tr ? "Oynanan maçlar" : "Results"}
              </h2>
              <span className="text-xs tabular-nums text-text-tertiary">{resultLines.length}</span>
            </div>
            {resultLines.length === 0 ? (
              <p className="border-t border-border-light py-8 text-center text-xs text-text-secondary">
                {tr ? "Henüz oynanmış maç yok." : "No completed games yet."}
              </p>
            ) : (
              <ul className="max-h-96 divide-y divide-border-light overflow-y-auto border-t border-border-light">
                {resultLines.map(renderRow)}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
