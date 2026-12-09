import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { Button, PageHeader, Tabs } from "./common";
import {
  fetchLeaderboard,
  fetchModelRecord,
  fetchMyHistory,
  fetchWeeklyLeaderboard,
  type BetHistoryRow,
  type LeaderRow,
  type ModelRecord,
} from "../api/pickem";
import { CURRENT_SEASON } from "../lib/constants";
import { openSignIn, useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";
import { LeaderboardCard, type LeaderboardScope } from "./pickem/LeaderboardCard";
import { MyPicks } from "./pickem/MyPicks";

type ViewTab = "picks" | "leaderboard";

/** Monday of the current US week (game dates are US dates), as YYYY-MM-DD. */
function weekStart(): string {
  const us = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const day = (us.getDay() + 6) % 7;
  us.setDate(us.getDate() - day);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

interface BoardLoaded {
  key: string;
  rows: LeaderRow[];
  model: ModelRecord | null;
  error: string | null;
}

interface HistoryLoaded {
  key: string;
  rows: BetHistoryRow[];
  error: string | null;
  at: number;
}

/** "Modeli yen": two-tab view with the user's pick cards and the weekly/season leaderboard. */
export default function PickemTab({ onOpenFixtures }: { onOpenFixtures?: () => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;

  const [view, setView] = useState<ViewTab>("picks");
  const [scope, setScope] = useState<LeaderboardScope>("week");
  const [boardReload, setBoardReload] = useState(0);
  const [historyReload, setHistoryReload] = useState(0);
  const [boardLoaded, setBoardLoaded] = useState<BoardLoaded | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState<HistoryLoaded | null>(null);

  const week = weekStart();
  const boardKey = `${scope}|${week}|${boardReload}`;
  const historyKey = userId ? `${userId}|${historyReload}` : null;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      scope === "week" ? fetchWeeklyLeaderboard(CURRENT_SEASON, week) : fetchLeaderboard(CURRENT_SEASON),
      fetchModelRecord(CURRENT_SEASON),
    ]).then(
      ([rows, model]) => !cancelled && setBoardLoaded({ key: boardKey, rows, model, error: null }),
      (err) =>
        !cancelled &&
        setBoardLoaded({
          key: boardKey,
          rows: [],
          model: null,
          error: err instanceof Error ? err.message : String(err),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [boardKey, scope, week]);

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

  const board = boardLoaded?.key === boardKey ? boardLoaded : null;
  const history = historyKey && historyLoaded?.key === historyKey ? historyLoaded : null;

  const rows = useMemo(
    () =>
      [...(board?.rows ?? [])].sort(
        (a, b) => b.correct - a.correct || a.graded - b.graded || a.display_name.localeCompare(b.display_name),
      ),
    [board?.rows],
  );

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <PageHeader
          eyebrow={CURRENT_SEASON}
          title={tr ? "Tahminler" : "Predictions"}
          subtitle={
            tr
              ? "Fikstürde maç başlamadan kazananı seç. Doğru tahminler burada sayılır; model de aynı maçlarda yarışır."
              : "Pick the winner in Fixtures before tip-off. Correct picks count here; the model competes on the same games."
          }
          actions={
            <>
              {onOpenFixtures && (
                <Button variant={userId ? "primary" : "secondary"} size="sm" onClick={onOpenFixtures}>
                  {tr ? "Fikstüre git" : "Open Fixtures"}
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </Button>
              )}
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
              ? "Bu oranlar asla bahis oranı değildir, ürettiğim modelin verdiği çıktılardır. Asla ve asla gerçek para ile bahis yapılmaz ve yapılamaz; sadece hiçbir karşılığı olmayan sanal coin ile oynanan bir tahmin oyunudur."
              : "These odds are never betting odds; they are purely outputs produced by my model. Real-money betting is never and cannot be done here; this is strictly a prediction game played with virtual coins that have no real-world value."}
          </p>
        </div>
      </div>

      <Tabs
        variant="underline"
        ariaLabel={tr ? "Tahminler sekmeleri" : "Predictions sections"}
        activeKey={view}
        onChange={setView}
        items={[
          {
            id: "picks",
            label: tr ? "Tahminlerim" : "My picks",
            count: userId && history ? history.rows.length : undefined,
          },
          {
            id: "leaderboard",
            label: tr ? "Puan tablosu" : "Leaderboard",
            count: board ? rows.length : undefined,
          },
        ]}
      />

      {view === "picks" ? (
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
      ) : (
        <LeaderboardCard
          scope={scope}
          onScopeChange={setScope}
          loading={!board}
          error={board?.error ?? null}
          rows={rows}
          model={board?.model ?? null}
          myId={userId ?? undefined}
          onRetry={() => setBoardReload((k) => k + 1)}
          onOpenFixtures={onOpenFixtures}
        />
      )}
    </div>
  );
}
