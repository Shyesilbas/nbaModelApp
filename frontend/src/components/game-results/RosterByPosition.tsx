import type { TeamRosterEntry } from "../../types/gameFeed";
import { updateUrlRoute } from "../../lib/router";
import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import type { InjuryBadge, PositionGroup } from "./useGameRosters";

// Row status as dot plus text (no pill): colored only when the player may miss the game.
const STATUS_DOT: Record<InjuryBadge["variant"], string> = {
  success: "bg-status-success",
  error: "bg-status-error",
  warning: "bg-status-warning",
  neutral: "bg-text-muted",
};
const STATUS_TEXT: Record<InjuryBadge["variant"], string> = {
  success: "text-text-tertiary",
  error: "text-status-error-text",
  warning: "text-status-warning-text",
  neutral: "text-text-tertiary",
};

function groupByPosition(roster: TeamRosterEntry[], positions: Record<number, PositionGroup>) {
  const guards: TeamRosterEntry[] = [];
  const forwards: TeamRosterEntry[] = [];
  const centers: TeamRosterEntry[] = [];

  roster.forEach((p) => {
    const pos = positions[p.PLAYER_ID] || "forward";
    if (pos === "guard") guards.push(p);
    else if (pos === "center") centers.push(p);
    else forwards.push(p);
  });

  return { guards, forwards, centers };
}

function PositionColumn({
  title,
  players,
  teamAbbr,
  injuryOf,
  tr,
}: {
  title: string;
  players: TeamRosterEntry[];
  teamAbbr: string;
  injuryOf: (team: string, playerName: string) => InjuryBadge;
  tr: boolean;
}) {
  return (
    <div className="min-w-48 flex-1">
      <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
        <span className="text-xs font-semibold text-text-secondary">
          {title}
        </span>
        <span className="text-xs font-medium tabular-nums text-text-muted">
          {players.length} {tr ? "oyuncu" : "players"}
        </span>
      </div>
      {players.length === 0 ? (
        <p className="py-2 text-xs italic text-text-muted">{tr ? "Oyuncu bulunmuyor" : "No players"}</p>
      ) : (
        <div className="space-y-1.5">
          {players.map((p) => {
            const playerName = p.PLAYER_NAME || `Player ${p.PLAYER_ID}`;
            const injury = injuryOf(teamAbbr, playerName);
            return (
              <button
                key={p.PLAYER_ID}
                type="button"
                onClick={() => updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID })}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-1.5 text-left transition-colors hover:bg-background-tertiary"
                title={injury.reason ? `${playerName}: ${injury.label} (${injury.reason})` : `${playerName}: ${injury.label}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <PlayerPhoto playerId={p.PLAYER_ID} name={playerName} size={32} />
                  <span className="truncate text-xs font-medium text-text-primary group-hover:underline">
                    {playerName}
                  </span>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${STATUS_TEXT[injury.variant]}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[injury.variant]}`} aria-hidden="true" />
                  {injury.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Pre-game roster of one team in guard, forward and center columns, each player with injury status. */
export function RosterByPosition({
  roster,
  teamAbbr,
  positions,
  injuryOf,
}: {
  roster: TeamRosterEntry[];
  teamAbbr: string;
  positions: Record<number, PositionGroup>;
  injuryOf: (team: string, playerName: string) => InjuryBadge;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const { guards, forwards, centers } = groupByPosition(roster, positions);
  const column = (title: string, players: TeamRosterEntry[]) => (
    <PositionColumn title={title} players={players} teamAbbr={teamAbbr} injuryOf={injuryOf} tr={tr} />
  );
  return (
    <div className="grid grid-cols-1 gap-6 pt-1 md:grid-cols-3">
      {column(tr ? "Guardlar" : "Guards", guards)}
      {column(tr ? "Forvetler" : "Forwards", forwards)}
      {column(tr ? "Pivotlar" : "Centers", centers)}
    </div>
  );
}
