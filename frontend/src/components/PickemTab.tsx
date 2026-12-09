import { useEffect, useState } from "react";
import { AlertTriangle, Trophy } from "lucide-react";
import { Button, Card, EmptyState, InlineError, PageHeader, Skeleton, Tabs } from "./common";
import { fetchLeaderboard, fetchModelRecord, fetchWeeklyLeaderboard, type LeaderRow, type ModelRecord } from "../api/pickem";
import { CURRENT_SEASON } from "../lib/constants";
import { openSignIn, useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";
import { MyPicks } from "./pickem/MyPicks";

type Scope = "week" | "season";

/** Monday of the current US week (game dates are US dates), as YYYY-MM-DD. */
function weekStart(): string {
  const us = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const day = (us.getDay() + 6) % 7;
  us.setDate(us.getDate() - day);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

const pct = (correct: number, graded: number) => (graded > 0 ? `${Math.round((correct / graded) * 100)}%` : "-");

interface Loaded {
  key: string;
  rows: LeaderRow[];
  model: ModelRecord | null;
  error: string | null;
}

/** "Modeli yen": the pick'em table for this week and the season, with the model as a reference row. */
export default function PickemTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const [scope, setScope] = useState<Scope>("week");
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const week = weekStart();
  const key = `${scope}|${week}|${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      scope === "week" ? fetchWeeklyLeaderboard(CURRENT_SEASON, week) : fetchLeaderboard(CURRENT_SEASON),
      fetchModelRecord(CURRENT_SEASON),
    ]).then(
      ([rows, model]) => !cancelled && setLoaded({ key, rows, model, error: null }),
      (err) => !cancelled && setLoaded({ key, rows: [], model: null, error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, scope, week]);

  const current = loaded?.key === key ? loaded : null;
  const rows = [...(current?.rows ?? [])].sort(
    (a, b) => b.correct - a.correct || a.graded - b.graded || a.display_name.localeCompare(b.display_name),
  );
  const myId = auth.session?.user.id;

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex items-start gap-3 rounded border border-status-warning-border bg-status-warning-bg p-4 text-status-warning-text"
      >
        <AlertTriangle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p className="text-sm">
          <span className="font-semibold">{tr ? "Uyarı:" : "Disclaimer:"}</span>{" "}
          {tr
            ? "Bu oranlar asla bahis oranı değildir, ürettiğim modelin verdiği çıktılardır. Asla ve asla gerçek para ile bahis yapılmaz ve yapılamaz; sadece hiçbir karşılığı olmayan sanal coin ile oynanan bir tahmin oyunudur."
            : "These odds are never betting odds; they are purely outputs produced by my model. Real-money betting is never and cannot be done here; this is strictly a prediction game played with virtual coins that have no real-world value."}
        </p>
      </div>

      <PageHeader
        title={tr ? "Modeli Yen" : "Beat the Model"}
        subtitle={
          tr
            ? "Fikstürde maç başlamadan kazananı seç. Doğru tahminler burada sayılır; model de aynı maçlarda yarışır."
            : "Pick the winner in Fixtures before tip-off. Correct picks count here; the model competes on the same games."
        }
        actions={
          !auth.session && auth.ready ? (
            <Button variant="primary" size="sm" onClick={() => openSignIn()}>
              {tr ? "Giriş yap ve katıl" : "Sign in to play"}
            </Button>
          ) : undefined
        }
      />

      <MyPicks />

      <h2 className="text-base font-semibold text-text-primary">{tr ? "Puan tablosu" : "Leaderboard"}</h2>
      <Tabs
        variant="segmented"
        ariaLabel={tr ? "Dönem" : "Period"}
        activeKey={scope}
        onChange={setScope}
        items={[
          { id: "week", label: tr ? "Bu hafta" : "This week" },
          { id: "season", label: tr ? "Sezon" : "Season" },
        ]}
      />

      {!current ? (
        <Card padding="none">
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </Card>
      ) : current.error ? (
        <InlineError
          title={tr ? "Puan tablosu yüklenemedi" : "Leaderboard failed to load"}
          message={current.error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Trophy size={20} strokeWidth={1.5} />}
          title={tr ? "Henüz sonuçlanan tahmin yok" : "No graded picks yet"}
          description={
            tr
              ? "Tahminler maç bitince sayılır. Fikstürde bir maç seç, sonuç gelince burada görünürsün."
              : "Picks count once the game is final. Pick a game in Fixtures and you appear here after the result."
          }
        />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-light text-xs text-text-secondary">
                <th className="w-10 px-4 py-2.5 text-left font-medium">#</th>
                <th className="px-2 py-2.5 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
                <th className="px-2 py-2.5 text-right font-medium">{tr ? "Doğru" : "Correct"}</th>
                <th className="px-2 py-2.5 text-right font-medium">%</th>
                <th className="px-4 py-2.5 text-right font-medium">{tr ? "Model aynı maçlarda" : "Model, same games"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {rows.map((r, i) => {
                const diff = r.correct - r.model_correct;
                return (
                  <tr key={r.user_id} className={r.user_id === myId ? "bg-accent-blue-50" : undefined}>
                    <td className="px-4 py-2.5 tabular-nums text-text-secondary">{i + 1}</td>
                    <td className="px-2 py-2.5 font-medium text-text-primary">{r.display_name}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-text-primary">
                      {r.correct}/{r.graded}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-text-secondary">{pct(r.correct, r.graded)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <span className="text-text-secondary">{r.model_correct}/{r.model_graded}</span>
                      {r.model_graded > 0 && diff !== 0 && (
                        <span className={`ml-2 font-medium ${diff > 0 ? "text-status-success-text" : "text-status-error-text"}`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {current && !current.error && current.model && (
        <p className="text-sm text-text-secondary">
          {tr ? "Modelin sezon başarısı" : "Model this season"}:{" "}
          <span className="font-medium tabular-nums text-text-primary">
            {current.model.correct}/{current.model.graded} ({pct(current.model.correct, current.model.graded)})
          </span>
        </p>
      )}
    </div>
  );
}
