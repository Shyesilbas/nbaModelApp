import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import { updateUrlRoute } from "../../lib/router";
import { getTeamShortName } from "../../lib/nbaTeams";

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
type Stat = "PTS" | "REB" | "AST";
const STATS: Stat[] = ["PTS", "REB", "AST"];

const val = (p: TopPerformerRow, k: Stat) =>
  Number(k === "PTS" ? (p.PTS ?? p.pts) : k === "REB" ? (p.REB ?? p.reb) : (p.AST ?? p.ast)) || 0;
const idOf = (p: TopPerformerRow) => Number(p.PLAYER_ID ?? p.player_id ?? 0);

/**
 * The game's best lines: the top scorers, with each category leader (points, rebounds, assists)
 * guaranteed a row; points stand out, the rest is written under the name.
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
    <section>
      <h2 className="text-lg font-semibold text-text-primary">{tr ? "Maçın öne çıkanları" : "Top performers"}</h2>
      <ul className="divide-y divide-border-light">
        {rows.map((p) => {
          const name = p.PLAYER_NAME ?? p.player_name ?? "";
          const team = p.TEAM_ABBREVIATION ?? p.team_abbreviation ?? "";
          const pid = idOf(p);
          const detail = [
            getTeamShortName(team, team),
            val(p, "REB") > 0 ? `${val(p, "REB")} ${tr ? "ribaund" : "reb"}` : null,
            val(p, "AST") > 0 ? `${val(p, "AST")} ${tr ? "asist" : "ast"}` : null,
          ].filter(Boolean);
          return (
            <li key={`${pid}-${team}`}>
              <button
                type="button"
                disabled={pid <= 0}
                onClick={() => openPlayer(pid)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default"
              >
                <PlayerPhoto playerId={pid} name={name} size={48} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-text-primary group-enabled:group-hover:underline">{name}</span>
                  <span className="block text-xs tabular-nums text-text-secondary">{detail.join(", ")}</span>
                </span>
                <span className="text-xl font-bold tabular-nums text-text-primary" aria-label={`${val(p, "PTS")} ${tr ? "sayı" : "points"}`}>
                  {val(p, "PTS")}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
