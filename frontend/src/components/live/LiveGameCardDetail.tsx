import { useEffect, useState } from "react";
import { Card, InlineError, Skeleton } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { isMockBase, liveBase } from "../../api/liveGame";
import { GameCardDetail, type GameCardDetailProps } from "../game-results/GameCardDetail";
import { statusText } from "./playText";
import { GAME_MS, useLiveGame } from "./useLive";

/**
 * The finished-game detail page fed by the live feed while the game is on: same hero, same tabs
 * (Feed, Game, both teams), refreshed every few seconds.
 */
export function LiveGameCardDetail({
  eventId,
  base = liveBase(),
  ...props
}: GameCardDetailProps & { eventId: string; base?: string }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const { game, error, freshIds, pushing } = useLiveGame(eventId, reloadKey, base);

  // The browser tab title follows the score while the game is open.
  useEffect(() => {
    if (!game || game.status.state === "pre") return;
    const previous = document.title;
    document.title = `${game.away.abbr} ${game.away.score}-${game.home.score} ${game.home.abbr} · ${statusText(game.status, tr)}`;
    return () => {
      document.title = previous;
    };
  }, [game, tr]);

  if (!game) {
    return error ? (
      <InlineError message={error || (tr ? "Canlı akış yüklenemedi" : "Live feed failed to load")} onRetry={() => setReloadKey((k) => k + 1)} />
    ) : (
      <div className="space-y-4" aria-busy="true">
        <Skeleton height={260} />
        <Skeleton height={420} />
      </div>
    );
  }

  const note = pushing
    ? tr
      ? "Canlı, anlık güncellenir"
      : "Live, updated as it happens"
    : isMockBase(base)
      ? tr
        ? "Yerel test akışı"
        : "Local test feed"
      : tr
        ? `Canlı, ${GAME_MS / 1000} saniyede bir güncellenir`
        : `Live, refreshed every ${GAME_MS / 1000} seconds`;

  return (
    <div className="space-y-4">
      {error && (
        <Card padding="sm">
          <p className="text-xs text-status-error-text">
            {tr ? "Son güncelleme alınamadı, tekrar deneniyor." : "Last update failed, retrying."}
          </p>
        </Card>
      )}
      <GameCardDetail {...props} live={{ game, freshIds, note }} />
    </div>
  );
}
