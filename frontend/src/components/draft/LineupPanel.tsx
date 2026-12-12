import { Lock, Plus, UserPlus, X } from "lucide-react";
import { Button, Card, ShareButton } from "../common";
import InjuryTag from "./InjuryTag";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { openSignIn } from "../../lib/auth";
import { LINEUP_SIZE, type DraftState } from "./useDraft";
import { matchup, mult, multTone, num, tipTime } from "./format";

interface Props {
  draft: DraftState;
  tr: boolean;
}

/** The user's five slots with lock state and live points, the running total and the projection. */
export default function LineupPanel({ draft, tr }: Props) {
  const { slots, userId, authReady, gameById, gameState, pendingId, remove } = draft;

  if (!userId) {
    return (
      <Card padding="none">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between xl:flex-col xl:items-stretch">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kadrom" : "My lineup"}</h2>
            <p className="mt-1 text-sm text-text-secondary">
              {tr
                ? "Kadronu kurmak ve sıralamaya girmek için giriş yap. Katılım ücretsiz."
                : "Sign in to build a lineup and join the standings. Free to play."}
            </p>
          </div>
          {authReady && (
            <Button variant="primary" className="shrink-0" leftIcon={<UserPlus size={16} strokeWidth={1.5} />} onClick={() => openSignIn()}>
              {tr ? "Giriş yap ve katıl" : "Sign in to play"}
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const total = slots.reduce((s, x) => s + x.points, 0);
  const projected = slots.reduce((s, x) => s + x.projected, 0);
  const started = slots.some((x) => x.locked);

  return (
    <Card padding="none">
      <div className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kadrom" : "My lineup"}</h2>
          <div className="flex items-center gap-2">
            {slots.length > 0 && (
              <ShareButton
                compact
                getPayload={() => {
                  const dayStr = draft.days[draft.dayKey];
                  const locale = tr ? "tr-TR" : "en-US";
                  const dateLabel = new Intl.DateTimeFormat(locale, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(`${dayStr}T12:00:00Z`));
                  const myBoardIdx = draft.board.findIndex((b) => b.user_id === userId);
                  return {
                    kind: "draft",
                    dateLabel,
                    players: slots.map((s) => ({
                      playerId: s.entry.player_id,
                      name: s.player?.name ?? String(s.entry.player_id),
                      team: s.player?.team ?? "",
                      matchup: s.player ? matchup(s.player.team, gameById.get(s.entry.game_id)) : undefined,
                      multiplier: s.entry.multiplier,
                      weighted: started ? s.points : null,
                      fp: started ? (s.entry.multiplier > 0 ? s.points / s.entry.multiplier : s.points) : null,
                    })),
                    totalPoints: started ? total : null,
                    rank: myBoardIdx >= 0 ? myBoardIdx + 1 : null,
                    entrants: draft.board.length > 0 ? draft.board.length : null,
                  };
                }}
              />
            )}
            <span className="text-sm tabular-nums text-text-secondary">
              {slots.length}/{LINEUP_SIZE}
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
              {started ? (tr ? "Puan" : "Points") : tr ? "Beklenen" : "Projected"}
              {started && draft.liveAt != null && (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden />
                  {tr ? "canlı" : "live"}
                </>
              )}
            </p>
            <p className="text-2xl font-semibold tabular-nums text-text-primary">{num(started ? total : projected, tr)}</p>
          </div>
          {started && (
            <div className="text-right">
              <p className="text-xs text-text-tertiary">{tr ? "Beklenen" : "Projected"}</p>
              <p className="text-sm font-medium tabular-nums text-text-secondary">{num(projected, tr)}</p>
            </div>
          )}
        </div>
        <div className="mt-3 flex gap-1" aria-hidden>
          {Array.from({ length: LINEUP_SIZE }, (_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${i < slots.length ? "bg-accent-blue" : "bg-background-tertiary"}`} />
          ))}
        </div>
      </div>

      <ul className="divide-y divide-border-light border-t border-border-light">
        {Array.from({ length: LINEUP_SIZE }, (_, i) => {
          const slot = slots[i];
          if (!slot) {
            return (
              <li key={`empty-${i}`} className="flex items-center gap-3 px-5 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-border text-text-tertiary">
                  <Plus size={14} strokeWidth={1.5} />
                </span>
                <span className="text-sm text-text-tertiary">{tr ? "Boş yer" : "Open slot"}</span>
              </li>
            );
          }
          const { entry, player, locked } = slot;
          const name = player?.name ?? String(entry.player_id);
          const game = gameById.get(entry.game_id);
          const state = gameState(entry.game_id);
          return (
            <li key={entry.player_id} className="flex items-center gap-3 px-5 py-3">
              <div className="relative shrink-0">
                <PlayerPhoto playerId={entry.player_id} name={name} size={40} />
                {player && (
                  <span className="absolute -bottom-1 -right-1 rounded-full bg-background-primary p-0.5">
                    <TeamLogo abbr={player.team} size={16} />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium text-text-primary">{name}</p>
                {state === "upcoming" && <InjuryTag injury={draft.injuryOf(player)} tr={tr} />}
                <p className="flex items-center gap-1 text-xs tabular-nums text-text-tertiary">
                  {state === "live" && <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden />}
                  <span>
                    {player ? matchup(player.team, game) : ""} ·{" "}
                    {state === "live" ? (tr ? "Canlı" : "Live") : state === "final" ? (tr ? "Bitti" : "Final") : game ? tipTime(game.start_utc, tr) : ""}
                  </span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums text-text-primary">
                  {slot.fp !== null ? num(slot.points, tr) : num(slot.projected, tr)}
                </p>
                <p className="text-xs tabular-nums text-text-tertiary">
                  {slot.fp !== null ? `${num(slot.fp, tr, 0)} FP` : tr ? "bekl." : "proj."} ·{" "}
                  <span className={multTone(entry.multiplier)}>{mult(entry.multiplier, tr)}</span>
                </p>
              </div>
              {locked ? (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center text-text-tertiary sm:h-8 sm:w-8">
                  <Lock size={14} strokeWidth={1.5} aria-label={tr ? "Kilitli" : "Locked"} />
                </span>
              ) : (
                <button
                  type="button"
                  disabled={pendingId === entry.player_id}
                  onClick={() => remove(entry.player_id)}
                  aria-label={tr ? `${name} çıkar` : `Remove ${name}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded text-text-tertiary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8 sm:w-8"
                >
                  <X size={16} strokeWidth={1.5} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
