import { useEffect, useState } from "react";
import { Button, Tabs } from "./common";
import { fetchMyHistory, fetchMySlips, type BetHistoryRow, type SlipHistoryRow } from "../api/pickem";
import { openSignIn, useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";
import { MyPicks } from "./pickem/MyPicks";
import { OpenGamesCard } from "./pickem/OpenGamesCard";

type ViewTab = "open" | "mine";

interface HistoryLoaded {
  key: string;
  rows: BetHistoryRow[];
  slips: SlipHistoryRow[];
  error: string | null;
  at: number;
}

/** Prediction game: games open for picks/slips, and the user's own picks & slips. */
export default function PickemTab({
  onOpenFixtures,
  onOpenGame,
}: {
  onOpenFixtures?: () => void;
  onOpenGame?: (gameId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;

  const [view, setView] = useState<ViewTab>("open");
  const [historyReload, setHistoryReload] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState<HistoryLoaded | null>(null);

  const historyKey = userId ? `${userId}|${historyReload}` : null;

  useEffect(() => {
    if (!historyKey || !userId) return;
    let cancelled = false;
    Promise.all([fetchMyHistory(userId), fetchMySlips(userId)]).then(
      ([rows, slips]) => !cancelled && setHistoryLoaded({ key: historyKey, rows, slips, error: null, at: Date.now() }),
      (err) =>
        !cancelled &&
        setHistoryLoaded({
          key: historyKey,
          rows: [],
          slips: [],
          error: err instanceof Error ? err.message : String(err),
          at: Date.now(),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [historyKey, userId]);

  const history = historyKey && historyLoaded?.key === historyKey ? historyLoaded : null;
  const totalCount = history ? history.rows.length + history.slips.length : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">{tr ? "Tahmin Oyunu" : "Prediction Game"}</h1>
        <Tabs
          variant="underline"
          ariaLabel={tr ? "Tahmin Oyunu sekmeleri" : "Prediction game sections"}
          activeKey={view}
          onChange={setView}
          items={[
            { id: "open", label: tr ? "Tahmin yapılabilir" : "Open for picks" },
            {
              id: "mine",
              label: tr ? "Tahminlerim" : "My picks",
              count: userId ? totalCount : undefined,
            },
          ]}
        />
        {!auth.session && auth.ready && (
          <Button variant="primary" size="sm" onClick={() => openSignIn()}>
            {tr ? "Giriş yap ve katıl" : "Sign in to play"}
          </Button>
        )}
      </div>

      {view === "open" ? (
        <OpenGamesCard
          tr={tr}
          onOpenGame={onOpenGame}
          onPlaced={() => setHistoryReload((k) => k + 1)}
          onOpenMine={() => setView("mine")}
        />
      ) : (
        <MyPicks
          signedIn={Boolean(userId)}
          balance={auth.balance}
          loading={Boolean(userId) && !history}
          error={history?.error ?? null}
          rows={history?.rows ?? []}
          slips={history?.slips ?? []}
          loadedAt={history?.at ?? 0}
          onRetry={() => setHistoryReload((k) => k + 1)}
          onSignIn={() => openSignIn()}
          onOpenFixtures={onOpenFixtures}
        />
      )}

      <p className="text-xs text-text-tertiary">
        {tr
          ? "Bu oranlar bahis oranı değil, yalnızca model çıktısıdır. Gerçek parayla oynanmaz; maddi değeri olmayan sanal coinlerle oynanan bir tahmin oyunudur."
          : "These are model outputs, not betting odds. No real money is involved — this is a prediction game played only with virtual coins of no monetary value."}
      </p>
    </div>
  );
}
