import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { EmptyState, InlineError, Modal, ShareButton, Skeleton } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import { fetchMyDraftDayDetail, type DraftDayPlayer, type DraftDayResult } from "../../api/draft";
import { mult, multTone, num } from "../draft/format";
import { liveFantasyFrom } from "../draft/liveScores";
import { scoreKey } from "../../api/draft";
import { useLiveDay } from "./useLiveDay";

interface Props {
  userId: string;
  draft: DraftDayResult | null;
  tr: boolean;
  onClose: () => void;
  onOpenPlayer: (playerId: number) => void;
}

interface Loaded {
  key: string;
  players: DraftDayPlayer[];
  error: string | null;
}

/** Shows the user's 5-player lineup and per-player fantasy breakdown for one past or active draft day. */
export function DraftDayModal({ userId, draft, tr, onClose, onOpenPlayer }: Props) {
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const day = draft?.game_date ?? null;
  const requestKey = day ? `${userId}|${day}|${reloadKey}` : null;

  useEffect(() => {
    if (!requestKey || !day) return;
    let cancelled = false;
    fetchMyDraftDayDetail(userId, day).then(
      (players) => !cancelled && setLoaded({ key: requestKey, players, error: null }),
      (err) => !cancelled && setLoaded({ key: requestKey, players: [], error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey, userId, day]);

  const stored = requestKey && loaded?.key === requestKey ? loaded : null;
  const liveDay = useLiveDay(day, stored && !stored.error ? stored.players : null);
  // Games still on take their points from the live box scores; stored final lines always win.
  const current = useMemo(() => {
    if (!stored || !liveDay) return stored;
    const pool = stored.players.map((p) => ({ player_id: p.player_id, name: p.name, team: p.team, game_id: p.game_id, avg_fp: 0, games: 0, multiplier: p.multiplier }));
    const live = liveFantasyFrom(liveDay.details, liveDay.games, pool);
    const players = stored.players
      .map((p) => {
        const l = p.final ? undefined : live[scoreKey(p.game_id, p.player_id)];
        return l ? { ...p, fp: l.fp, weighted: Math.round(l.fp * p.multiplier * 10) / 10 } : p;
      })
      .sort((a, b) => (b.weighted ?? -Infinity) - (a.weighted ?? -Infinity) || b.multiplier - a.multiplier);
    return { ...stored, players };
  }, [stored, liveDay]);
  const liveOn = Boolean(liveDay);
  const totalPoints = liveOn && current
    ? Math.round(current.players.reduce((sum, p) => sum + (p.weighted ?? 0), 0) * 10) / 10
    : (draft?.points ?? 0);
  const locale = tr ? "tr-TR" : "en-US";
  const dateLabel = day
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
        new Date(`${day}T12:00:00Z`),
      )
    : "";

  const subtitle = draft
    ? liveOn
      ? tr
        ? `Maçlar sürüyor · ${num(totalPoints, tr)} puan`
        : `Games in progress · ${num(totalPoints, tr)} pts`
      : draft.rank != null
      ? tr
        ? `${draft.rank}. sıra / ${draft.entrants.toLocaleString(locale)} kadro · ${num(draft.points, tr)} puan${draft.prize != null ? ` · +${draft.prize.toLocaleString(locale)} coin` : ""}`
        : `#${draft.rank} of ${draft.entrants.toLocaleString(locale)} lineups · ${num(draft.points, tr)} pts${draft.prize != null ? ` · +${draft.prize.toLocaleString(locale)} coins` : ""}`
      : tr
        ? `${draft.players}/5 oyuncu · maçlar henüz başlamadı`
        : `${draft.players}/5 players · games have not started yet`
    : undefined;

  const matchupText = (p: DraftDayPlayer) => {
    if (!p.home || !p.away || !p.team) return p.team;
    const opp = p.home === p.team ? `vs ${p.away}` : `@ ${p.home}`;
    return `${p.team} · ${opp}`;
  };

  return (
    <Modal
      isOpen={Boolean(draft)}
      onClose={onClose}
      maxWidth="md"
      title={day ? `${dateLabel} · ${tr ? "Günlük Draft" : "Daily Draft"}` : ""}
      description={subtitle}
    >
      {!current ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : current.error ? (
        <InlineError
          title={tr ? "Kadro yüklenemedi" : "Lineup failed to load"}
          message={current.error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : current.players.length === 0 ? (
        <EmptyState
          compact
          icon={<Users size={20} strokeWidth={1.5} />}
          title={tr ? "Kadro bulunamadı" : "No lineup found"}
          description={tr ? "Bu gün için kayıtlı oyuncu görünmüyor." : "No drafted players were found for this day."}
        />
      ) : (
        <div>
          <ul className="divide-y divide-border-light">
            {current.players.map((p) => (
              <li key={p.player_id} className="flex items-center gap-3 py-3 first:pt-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPlayer(p.player_id);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded text-left transition-colors hover:text-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                >
                  <PlayerPhoto playerId={p.player_id} name={p.name} size={36} className="shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text-primary">{p.name}</span>
                    <span className="block text-xs tabular-nums text-text-tertiary">{matchupText(p)}</span>
                  </span>
                </button>
                <span className={`shrink-0 text-xs font-medium tabular-nums ${multTone(p.multiplier)}`}>
                  {mult(p.multiplier, tr)}
                </span>
                <div className="w-24 shrink-0 text-right tabular-nums">
                  {p.weighted != null ? (
                    <>
                      <p className="text-sm font-semibold text-text-primary">{num(p.weighted, tr)}</p>
                      <p className="text-xs text-text-tertiary">
                        {num(p.fp ?? 0, tr)} × {mult(p.multiplier, tr)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-text-tertiary">
                      {p.game_finished ? (tr ? "Oynamadı" : "DNP") : tr ? "Bekliyor" : "Pending"}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {draft && (
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-light pt-3 text-sm tabular-nums">
              <div className="flex items-center gap-3">
                <ShareButton
                  getPayload={() => ({
                    kind: "draft",
                    dateLabel,
                    players: current.players.map((p) => ({
                      playerId: p.player_id,
                      name: p.name,
                      team: p.team,
                      matchup: matchupText(p),
                      multiplier: p.multiplier,
                      weighted: p.weighted,
                      fp: p.fp,
                    })),
                    totalPoints,
                    rank: draft.rank,
                    entrants: draft.entrants,
                    prize: draft.prize,
                  })}
                />
                <span className="font-medium text-text-secondary">{tr ? "Toplam puan" : "Total points"}</span>
              </div>
              <div className="flex items-baseline gap-3">
                {draft.prize != null && (
                  <span className="text-xs font-semibold text-status-success-text">
                    +{draft.prize.toLocaleString(locale)} coin
                  </span>
                )}
                <span className="text-base font-semibold text-text-primary">{num(totalPoints, tr)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
