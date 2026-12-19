import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import { updateUrlRoute } from "../../lib/router";
import { Card } from "../common";

export interface TopPerformerRow {
  PTS?: number | null;
  pts?: number | null;
  REB?: number | null;
  reb?: number | null;
  AST?: number | null;
  ast?: number | null;
  MIN?: number | null;
  min?: number | null;
  PLAYER_NAME?: string;
  player_name?: string;
  TEAM_ABBREVIATION?: string;
  team_abbreviation?: string;
  PLAYER_ID?: number;
  player_id?: number;
}

const SHOWN = 5;
/** One width for the header labels and the numbers below them. */
const STAT_COL = "w-10 text-right sm:w-14";
type Stat = "PTS" | "REB" | "AST";
const STATS: Stat[] = ["PTS", "REB", "AST"];

const val = (p: TopPerformerRow, k: Stat) =>
  Number(k === "PTS" ? (p.PTS ?? p.pts) : k === "REB" ? (p.REB ?? p.reb) : (p.AST ?? p.ast)) || 0;
const idOf = (p: TopPerformerRow) => Number(p.PLAYER_ID ?? p.player_id ?? 0);

/**
 * The game's best lines in one list: the top scorers, with each category leader (points, rebounds,
 * assists) guaranteed a row and his leading number in bold primary text (the rest muted), so a player who leads two
 * categories appears once.
 */
export function TopPerformers({
  topGame,
  onSelectPlayer,
}: {
  /** Both teams' players, highest scorer first. */
  topGame: TopPerformerRow[];
  onSelectPlayer?: (playerId: number) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  if (topGame.length === 0) return null;

  const leaderOf = (k: Stat) => topGame.reduce((best, p) => (val(p, k) > val(best, k) ? p : best), topGame[0]);
  const leaders = new Map(STATS.map((k) => [k, leaderOf(k)]));
  const rows = topGame.slice(0, SHOWN);
  for (const k of STATS) {
    const leader = leaders.get(k)!;
    if (rows.includes(leader)) continue;
    // Swap out the lowest scorer who leads nothing.
    const drop = [...rows].reverse().find((p) => ![...leaders.values()].includes(p));
    if (drop) rows[rows.indexOf(drop)] = leader;
  }
  rows.sort((a, b) => val(b, "PTS") - val(a, "PTS"));

  const openPlayer = (playerId: number) => {
    if (!playerId) return;
    if (onSelectPlayer) onSelectPlayer(playerId);
    else updateUrlRoute({ tab: "player-profile", playerId });
  };

  return (
    <Card>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-text-primary">{tr ? "Öne çıkanlar" : "Top performers"}</h3>
        <span className="flex shrink-0 text-xs text-text-muted" aria-hidden="true">
          {STATS.map((k) => (
            <span key={k} className={STAT_COL}>
              {k}
            </span>
          ))}
        </span>
      </div>
      <div className="divide-y divide-border-light">
        {rows.map((p) => {
          const name = p.PLAYER_NAME ?? p.player_name ?? "—";
          const team = p.TEAM_ABBREVIATION ?? p.team_abbreviation ?? "";
          const pid = idOf(p);
          const min = p.MIN ?? p.min;
          return (
            <button
              key={`${pid}-${team}`}
              type="button"
              disabled={!pid}
              onClick={() => openPlayer(pid)}
              className="group -mx-2 flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-2.5 text-left transition-colors hover:bg-background-tertiary disabled:cursor-default"
            >
              <span className="flex min-w-0 items-center gap-3">
                <PlayerPhoto playerId={pid} name={name} size={32} className="shrink-0" />
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm font-medium text-text-primary group-hover:underline">{name}</span>
                  <span className="block text-xs tabular-nums text-text-muted">
                    {team}
                    {min != null ? ` · ${Math.round(Number(min))} ${tr ? "dk" : "min"}` : ""}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-baseline tabular-nums">
                {STATS.map((k) => {
                  const leads = leaders.get(k) === p && val(p, k) > 0;
                  return (
                    <span
                      key={k}
                      className={`${STAT_COL} text-sm ${leads ? "font-semibold text-text-primary" : "text-text-tertiary"}`}
                      aria-label={`${val(p, k)} ${k}${leads ? (tr ? ", maçın lideri" : ", game leader") : ""}`}
                    >
                      {val(p, k)}
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
