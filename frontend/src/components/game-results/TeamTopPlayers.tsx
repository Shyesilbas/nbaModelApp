import PlayerPhoto from "../PlayerPhoto";
import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { PlayerBoxScore } from "./types";

/** A team's three best scorers as cards above its table. */
export function TeamTopPlayers({ players, onSelect }: { players: PlayerBoxScore[]; onSelect: (p: PlayerBoxScore) => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const top = [...players]
    .filter((p) => (p.PTS ?? 0) > 0)
    .sort((a, b) => (b.PTS ?? 0) - (a.PTS ?? 0))
    .slice(0, 3);
  if (top.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {top.map((p) => {
        const detail = [
          p.REB ? `${p.REB} ${tr ? "ribaund" : "reb"}` : null,
          p.AST ? `${p.AST} ${tr ? "asist" : "ast"}` : null,
        ].filter(Boolean);
        return (
          <Card key={p.PLAYER_ID} padding="none">
            <button
              type="button"
              onClick={() => onSelect(p)}
              className="group flex h-full w-full cursor-pointer items-center gap-4 rounded-md p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <PlayerPhoto playerId={p.PLAYER_ID} name={p.PLAYER_NAME} size={64} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-text-primary group-hover:underline">{p.PLAYER_NAME}</span>
                <span className="block text-2xl font-bold tabular-nums text-text-primary">
                  {p.PTS} {tr ? "sayı" : "pts"}
                </span>
                {detail.length > 0 && <span className="block text-xs tabular-nums text-text-secondary">{detail.join(", ")}</span>}
              </span>
            </button>
          </Card>
        );
      })}
    </div>
  );
}
