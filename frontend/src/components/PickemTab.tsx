import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, PageHeader, Tabs } from "./common";
import { fetchMyHistory, type BetHistoryRow } from "../api/pickem";
import { CURRENT_SEASON } from "../lib/constants";
import { openSignIn, useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";
import { MyPicks } from "./pickem/MyPicks";
import { OpenGamesCard } from "./pickem/OpenGamesCard";

type ViewTab = "open" | "mine";

interface HistoryLoaded {
  key: string;
  rows: BetHistoryRow[];
  error: string | null;
  at: number;
}

/** Prediction game: games open for picks, and the user's own picks. The coin table lives on its own page. */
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
    fetchMyHistory(userId).then(
      (rows) => !cancelled && setHistoryLoaded({ key: historyKey, rows, error: null, at: Date.now() }),
      (err) =>
        !cancelled &&
        setHistoryLoaded({
          key: historyKey,
          rows: [],
          error: err instanceof Error ? err.message : String(err),
          at: Date.now(),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [historyKey, userId]);

  const history = historyKey && historyLoaded?.key === historyKey ? historyLoaded : null;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          eyebrow={CURRENT_SEASON}
          title={tr ? "Tahmin Oyunu" : "Prediction Game"}
          subtitle={
            tr
              ? "Maç başlamadan kazananı ya da handikapı seç, coin koy. Oranlar ve handikap çizgisi modelin tahmininden gelir; kazandığın coin Sıralama sayfasında sayılır."
              : "Before tip-off, pick the winner or the handicap and stake coins. Odds and handicap lines come from the model's forecast; the coins you win count on the Leaderboard page."
          }
          actions={
            <>
              {!auth.session && auth.ready && (
                <Button variant="primary" size="sm" onClick={() => openSignIn()}>
                  {tr ? "Giriş yap ve katıl" : "Sign in to play"}
                </Button>
              )}
            </>
          }
        />

        <div
          role="note"
          className="flex items-start gap-2.5 rounded border border-status-warning-border bg-status-warning-bg px-4 py-3 text-status-warning-text"
        >
          <AlertTriangle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="text-xs leading-relaxed sm:text-sm">
            <span className="font-semibold">{tr ? "Uyarı:" : "Disclaimer:"}</span>{" "}
            {tr
              ? "Bu oranlar bahis oranı değil, yalnızca model çıktısıdır. Gerçek parayla oynanmaz; maddi değeri olmayan sanal coinlerle oynanan bir tahmin oyunudur."
              : "These are model outputs, not betting odds. No real money is involved — this is a prediction game played only with virtual coins of no monetary value."}
          </p>
        </div>
      </div>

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
            count: userId && history ? history.rows.length : undefined,
          },
        ]}
      />

      {view === "open" ? (
        <OpenGamesCard tr={tr} onOpenGame={onOpenGame} />
      ) : (
        <MyPicks
          signedIn={Boolean(userId)}
          balance={auth.balance}
          loading={Boolean(userId) && !history}
          error={history?.error ?? null}
          rows={history?.rows ?? []}
          loadedAt={history?.at ?? 0}
          onRetry={() => setHistoryReload((k) => k + 1)}
          onSignIn={() => openSignIn()}
          onOpenFixtures={onOpenFixtures}
        />
      )}
    </div>
  );
}
