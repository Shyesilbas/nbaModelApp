import { useEffect, useMemo, useState } from "react";
import { ListChecks } from "lucide-react";
import { EmptyState, InlineError, Modal, ShareButton, Skeleton } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import { fetchMyStatPickDayDetail, type StatPickDayPlayer, type StatPickDaySummary } from "../../api/statPick";
import { TARGET_LABEL } from "../statpick/labels";
import { mult } from "../draft/format";
import { liveStatLinesFrom } from "../statpick/liveStats";
import { scoreKey } from "../../api/draft";
import { useLiveDay } from "./useLiveDay";

interface Props {
  userId: string;
  daySummary: StatPickDaySummary | null;
  tr: boolean;
  onClose: () => void;
  onOpenPlayer: (playerId: number) => void;
}

interface Loaded {
  key: string;
  players: StatPickDayPlayer[];
  error: string | null;
}

/** Shows the user's chosen players and hit/miss results for one stat pick day. */
export function StatPickDayModal({ userId, daySummary, tr, onClose, onOpenPlayer }: Props) {
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const day = daySummary?.game_date ?? null;
  const requestKey = day ? `${userId}|${day}|${reloadKey}` : null;

  useEffect(() => {
    if (!requestKey || !day) return;
    let cancelled = false;
    fetchMyStatPickDayDetail(userId, day).then(
      (players) => !cancelled && setLoaded({ key: requestKey, players, error: null }),
      (err) => !cancelled && setLoaded({ key: requestKey, players: [], error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey, userId, day]);

  const stored = requestKey && loaded?.key === requestKey ? loaded : null;
  const liveDay = useLiveDay(day, stored && !stored.error ? stored.players : null);
  // Games still on take their values from the live box scores; a reached target is already a hit.
  const current = useMemo(() => {
    if (!stored) return null;
    if (!liveDay) return { ...stored, players: stored.players.map((p) => ({ ...p, live: false })) };
    const pool = stored.players.map((p) => ({
      player_id: p.player_id,
      name: p.name,
      team: p.team,
      game_id: p.game_id,
      avg: { pts: null, reb: null, ast: null, fg3m: null },
    }));
    const live = liveStatLinesFrom(liveDay.details, liveDay.games, pool);
    const players = stored.players.map((p) => {
      const l = p.game_finished ? undefined : live[scoreKey(p.game_id, p.player_id)];
      if (!l) return { ...p, live: false };
      const value = l[p.stat];
      return { ...p, value, hit: value != null && value >= p.target ? true : null, live: true };
    });
    return { ...stored, players };
  }, [stored, liveDay]);
  const liveOn = Boolean(liveDay);
  const liveHits = current ? current.players.filter((p) => p.hit === true).length : 0;
  const locale = tr ? "tr-TR" : "en-US";
  const dateLabel = day
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
        new Date(`${day}T12:00:00Z`),
      )
    : "";

  const subtitle = daySummary
    ? liveOn && daySummary.hits == null
      ? tr
        ? `Maçlar sürüyor · şu an ${liveHits}/${daySummary.picks} tuttu`
        : `Games in progress · ${liveHits}/${daySummary.picks} hit so far`
      : daySummary.hits != null
      ? tr
        ? `${daySummary.hits}/${daySummary.picks} tuttu${daySummary.coins && daySummary.coins > 0 ? ` · +${daySummary.coins.toLocaleString(locale)} coin` : ""}`
        : `${daySummary.hits}/${daySummary.picks} hit${daySummary.coins && daySummary.coins > 0 ? ` · +${daySummary.coins.toLocaleString(locale)} coins` : ""}`
      : tr
        ? `${daySummary.picks}/4 hedef seçildi · sonuç bekleniyor`
        : `${daySummary.picks}/4 targets picked · pending`
    : undefined;

  const matchupText = (p: StatPickDayPlayer) => {
    if (!p.home || !p.away || !p.team) return p.team;
    const opp = p.home === p.team ? `vs ${p.away}` : `@ ${p.home}`;
    return `${p.team} · ${opp}`;
  };

  return (
    <Modal
      isOpen={Boolean(daySummary)}
      onClose={onClose}
      maxWidth="md"
      title={day ? `${dateLabel} · ${tr ? "İstatistik Tahmini" : "Stat Picks"}` : ""}
      description={subtitle}
    >
      {!current ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : current.error ? (
        <InlineError
          title={tr ? "Seçimler yüklenemedi" : "Picks failed to load"}
          message={current.error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : current.players.length === 0 ? (
        <EmptyState
          compact
          icon={<ListChecks size={20} strokeWidth={1.5} />}
          title={tr ? "Seçim bulunamadı" : "No picks found"}
          description={tr ? "Bu gün için kayıtlı istatistik tahmini görünmüyor." : "No stat picks were found for this day."}
        />
      ) : (
        <div>
          <ul className="divide-y divide-border-light">
            {current.players.map((p) => {
              const dot =
                p.hit === true ? "bg-status-success" : p.hit === false ? "bg-status-error" : "bg-text-tertiary";
              const statusText =
                p.hit === true
                  ? tr
                    ? "Tuttu"
                    : "Hit"
                  : p.hit === false
                    ? tr
                      ? "Tutmadı"
                      : "Missed"
                    : p.live
                      ? tr
                        ? "Sürüyor"
                        : "In progress"
                      : tr
                        ? "Bekliyor"
                        : "Pending";
              const statusTone =
                p.hit === true
                  ? "text-status-success-text"
                  : p.hit === false
                    ? "text-status-error-text"
                    : "text-text-tertiary";

              return (
                <li key={p.stat} className="flex items-center gap-3 py-3 first:pt-0">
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
                      <span className="block text-xs tabular-nums text-text-tertiary">
                        {TARGET_LABEL[p.stat][tr ? 0 : 1]}
                        {p.multiplier > 1.0 && <span className="ml-1 font-semibold text-accent-blue">{mult(p.multiplier, tr)}</span>}
                        {" · "}
                        {matchupText(p)}
                      </span>
                    </span>
                  </button>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className={`text-sm font-semibold ${statusTone}`}>
                      {p.value != null ? `${p.value} / ${p.target}` : p.game_finished ? (tr ? "Oynamadı" : "DNP") : "-"}
                    </p>
                    <p className="flex items-center justify-end gap-1.5 text-xs text-text-tertiary">
                      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
                      {statusText}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          {daySummary && (
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-light pt-3 text-sm tabular-nums">
              <div className="flex items-center gap-3">
                <ShareButton
                  getPayload={() => ({
                    kind: "stat-pick",
                    dateLabel,
                    picks: current.players.map((p) => ({
                      statLabel: TARGET_LABEL[p.stat][tr ? 0 : 1],
                      playerId: p.player_id,
                      playerName: p.name,
                      team: p.team,
                      target: p.target,
                      multiplier: p.multiplier,
                      actual: p.value,
                      hit: p.hit,
                    })),
                    hits: daySummary.hits,
                    totalPicks: daySummary.picks,
                    coins: daySummary.coins,
                  })}
                />
                {daySummary.hits != null && (
                  <span className="font-medium text-text-secondary">{tr ? "Gün sonucu" : "Day result"}</span>
                )}
              </div>
              {daySummary.hits != null && (
                <div className="flex items-baseline gap-3">
                  <span className="text-text-primary">
                    {daySummary.hits}/{daySummary.picks} {tr ? "tuttu" : "hit"}
                  </span>
                  {daySummary.coins != null && daySummary.coins > 0 && (
                    <span className="text-xs font-semibold text-status-success-text">
                      +{daySummary.coins.toLocaleString(locale)} coin
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
