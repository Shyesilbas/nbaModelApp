import { useEffect, useState } from "react";
import { List } from "lucide-react";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import { LiveFeed } from "../live/LiveFeed";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { clearFinishedEspnCache, loadFinishedEspnGame } from "../../lib/finishedEspn";
import { useLanguage } from "../../context/useLanguage";

const EMPTY_FRESH = new Set<string>();

interface Props {
  gameId: string;
  gameDate: string;
  homeAbbr: string;
  awayAbbr: string;
  /** Pre-loaded ESPN detail when GameCardDetail has already fetched it for charts. */
  prefetched?: LiveGameDetail | null;
  onSelectAthlete?: (athleteId: string) => void;
}

interface Loaded {
  key: string;
  detail: LiveGameDetail | null;
  error: string | null;
}

const photoFor = (a: LiveAthlete | undefined) => ({
  playerId: 0,
  src: a?.headshot ?? null,
});

/** On-demand full play-by-play for finished games, backed by persistent browser & edge cache. */
export function PlayByPlayTab({ gameId, gameDate, homeAbbr, awayAbbr, prefetched, onSelectAthlete }: Props) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const requestKey = `${gameId}|${gameDate.slice(0, 10)}|${awayAbbr}@${homeAbbr}|${reloadKey}`;

  useEffect(() => {
    if (prefetched) return;
    const ctrl = new AbortController();
    loadFinishedEspnGame(gameId, gameDate, homeAbbr, awayAbbr, ctrl.signal).then(
      (detail) => {
        if (!ctrl.signal.aborted) setLoaded({ key: requestKey, detail, error: null });
      },
      (err) => {
        if (!ctrl.signal.aborted) {
          setLoaded({
            key: requestKey,
            detail: null,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },
    );
    return () => ctrl.abort();
  }, [prefetched, requestKey, gameId, gameDate, homeAbbr, awayAbbr]);

  const detail = prefetched ?? (loaded?.key === requestKey ? loaded.detail : undefined);
  const error = prefetched ? null : loaded?.key === requestKey ? loaded.error : null;

  if (detail === undefined && !error) {
    return (
      <Card padding="none">
        <div className="space-y-3 p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <InlineError
        title={tr ? "Maç akışı yüklenemedi" : "Play-by-play failed to load"}
        message={error}
        onRetry={() => {
          clearFinishedEspnCache(gameId, gameDate, homeAbbr, awayAbbr);
          setReloadKey((k) => k + 1);
        }}
      />
    );
  }

  if (!detail) {
    return (
      <EmptyState
        icon={<List size={20} strokeWidth={1.5} />}
        title={tr ? "Tam maç akışı bulunamadı" : "Full play-by-play not available"}
        description={
          tr
            ? "Bu arşiv maçı için tam play-by-play kaydı mevcut değil. Maçın kritik anlarını Önemli Anlar sekmesinde görebilirsin."
            : "Full play-by-play is not available for this archived game. Key moments are still available in Highlights."
        }
      />
    );
  }

  return <LiveFeed game={detail} freshIds={EMPTY_FRESH} photoFor={photoFor} onSelectAthlete={onSelectAthlete} />;
}
