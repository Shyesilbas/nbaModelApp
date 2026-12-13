import type { LiveGameDetail } from "../../api/liveGame";
import { pctNum, pctText } from "./livePlayerFormat";

export function MetricBarRow({ label, made, att }: { label: string; made: number; att: number }) {
  const width = pctNum(made, att);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="tabular-nums">
          <span className="font-semibold text-text-primary">
            {made}/{att}
          </span>
          <span className="ml-2 text-xs text-text-tertiary">{pctText(made, att)}</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-background-tertiary" aria-hidden="true">
        <div
          className="h-full rounded-full bg-accent-blue transition-all duration-300"
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

/** A player's short name; a button that opens that player, plain text for the player on screen. */
export function PlayerLink({
  game,
  id,
  currentId,
  onSelect,
}: {
  game: LiveGameDetail;
  id: string | null | undefined;
  currentId: string;
  onSelect: (athleteId: string) => void;
}) {
  const label = id ? game.athletes[id]?.shortName ?? "" : "";
  if (!id || !label) return null;
  if (id === currentId) return <span className="font-medium text-text-primary">{label}</span>;
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className="cursor-pointer font-medium text-text-primary underline-offset-2 hover:text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
    >
      {label}
    </button>
  );
}
