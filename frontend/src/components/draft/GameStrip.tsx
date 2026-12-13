import TeamLogo from "../TeamLogo";
import type { DraftGame } from "../../api/draft";
import type { GameState } from "./useDraft";
import { tipTime } from "../../lib/dates";

interface Props {
  games: DraftGame[];
  gameState: (gameId: string) => GameState;
  selected: string | null;
  onSelect: (gameId: string | null) => void;
  tr: boolean;
}

/** The day's games as filter chips: both logos, tip-off in Istanbul time, live or final state. */
export default function GameStrip({ games, gameState, selected, onSelect, tr }: Props) {
  const sorted = [...games].sort((a, b) => a.start_utc.localeCompare(b.start_utc) || a.home.localeCompare(b.home));
  const chip = (active: boolean) =>
    `flex h-14 shrink-0 items-center gap-2 rounded border px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
      active
        ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
        : "border-border-light bg-background-primary text-text-primary shadow-sm hover:border-border"
    }`;

  return (
    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label={tr ? "Maça göre filtrele" : "Filter by game"}>
      <button type="button" aria-pressed={selected === null} onClick={() => onSelect(null)} className={chip(selected === null)}>
        <span className="text-sm font-medium">{tr ? "Tüm maçlar" : "All games"}</span>
        <span className="text-xs tabular-nums text-text-tertiary">{games.length}</span>
      </button>
      {sorted.map((g) => {
        const state = gameState(g.game_id);
        const active = selected === g.game_id;
        return (
          <button
            key={g.game_id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : g.game_id)}
            className={chip(active)}
          >
            <span className="flex items-center -space-x-1">
              <TeamLogo abbr={g.away} size={22} />
              <TeamLogo abbr={g.home} size={22} />
            </span>
            <span className="leading-tight">
              <span className="block text-xs font-medium tabular-nums">
                {g.away} @ {g.home}
              </span>
              <span className="flex items-center gap-1 text-xs tabular-nums text-text-tertiary">
                {state === "live" && <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden />}
                {state === "live" ? (tr ? "Canlı" : "Live") : state === "final" ? (tr ? "Bitti" : "Final") : tipTime(g.start_utc, tr)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
