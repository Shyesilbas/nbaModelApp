import { useEffect, useState } from "react";
import { Medal } from "lucide-react";
import { Card, EmptyState, InlineError, PageHeader, SegmentedControl, Skeleton } from "./common";
import { fetchCoinLeaderboard, type CoinRow } from "../api/pickem";
import { CURRENT_SEASON } from "../lib/constants";
import { useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";

type Scope = "week" | "season";

/** Monday of the current US week (game dates are US dates), as YYYY-MM-DD. */
function weekStart(): string {
  const us = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  us.setDate(us.getDate() - ((us.getDay() + 6) % 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

const SEASON_FROM = `${CURRENT_SEASON.slice(0, 4)}-09-01`;

/** Coins won across the three games (pick'em, daily draft, stat picks), this week or this season. */
export default function LeaderboardTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const myId = auth.session?.user.id;
  const [scope, setScope] = useState<Scope>("week");
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; rows: CoinRow[]; error: string | null } | null>(null);
  const from = scope === "week" ? weekStart() : SEASON_FROM;
  const key = `${from}|${reload}`;

  useEffect(() => {
    let cancelled = false;
    fetchCoinLeaderboard(from).then(
      (rows) => !cancelled && setLoaded({ key, rows, error: null }),
      (err) => !cancelled && setLoaded({ key, rows: [], error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, from]);

  const board = loaded?.key === key ? loaded : null;
  const locale = tr ? "tr-TR" : "en-US";
  const coins = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString(locale)}`;
  const tone = (n: number) => (n > 0 ? "text-status-success-text" : n < 0 ? "text-status-error-text" : "text-text-tertiary");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={CURRENT_SEASON}
        title={tr ? "Sıralama" : "Leaderboard"}
        subtitle={
          tr
            ? "Tahmin Oyunu, Günlük Draft ve İstatistik Tahmini'nden kazanılan coin. Başlangıç ve günlük hediye coin sayılmaz; tahminler maç bitince sayılır."
            : "Coins won in the Prediction Game, Daily Draft and Stat Picks. Start and daily gift coins do not count; picks count once the game is over."
        }
        actions={
          <SegmentedControl
            ariaLabel={tr ? "Dönem" : "Period"}
            value={scope}
            onChange={setScope}
            items={[
              { id: "week", label: tr ? "Bu hafta" : "This week" },
              { id: "season", label: tr ? "Sezon" : "Season" },
            ]}
          />
        }
      />

      {!board ? (
        <Card padding="none">
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </Card>
      ) : board.error ? (
        <InlineError title={tr ? "Sıralama yüklenemedi" : "Leaderboard failed to load"} message={board.error} onRetry={() => setReload((k) => k + 1)} />
      ) : board.rows.length === 0 ? (
        <EmptyState
          icon={<Medal size={20} strokeWidth={1.5} />}
          title={tr ? "Henüz kazanılan coin yok" : "No coins won yet"}
          description={
            tr
              ? "Tahminler maç bitince, draft ve istatistik ödülleri gün bitince buraya eklenir."
              : "Picks are added when the game is over, draft and stat prizes when the day is over."
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-light bg-background-secondary text-xs text-text-tertiary">
                <th scope="col" className="w-12 px-4 py-2.5 text-left font-medium">
                  #
                </th>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">
                  {tr ? "Oyuncu" : "Player"}
                </th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                  {tr ? "Tahmin" : "Picks"}
                </th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                  Draft
                </th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                  {tr ? "İstatistik" : "Stats"}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tr ? "Kazanılan" : "Won"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {board.rows.map((r) => {
                // Equal totals share a rank.
                const rank = board.rows.filter((x) => x.total > r.total).length + 1;
                const isMe = r.user_id === myId;
                return (
                  <tr key={r.user_id} className={isMe ? "bg-accent-blue-50" : undefined}>
                    <td className={`px-4 py-2.5 tabular-nums ${rank <= 3 ? "font-semibold text-text-primary" : "text-text-tertiary"}`}>{rank}</td>
                    <td className="px-3 py-2.5">
                      <span className={`font-medium ${isMe ? "text-accent-blue-800" : "text-text-primary"}`}>{r.display_name}</span>
                      {isMe && <span className="ml-2 text-xs text-text-tertiary">{tr ? "sen" : "you"}</span>}
                      <span className="block text-xs tabular-nums text-text-tertiary sm:hidden">
                        {tr ? "Tahmin" : "Picks"} {coins(r.picks)} · Draft {coins(r.draft)} · {tr ? "İstatistik" : "Stats"} {coins(r.stat)}
                      </span>
                    </td>
                    <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.picks)}`}>{coins(r.picks)}</td>
                    <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.draft)}`}>{coins(r.draft)}</td>
                    <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.stat)}`}>{coins(r.stat)}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${tone(r.total)}`}>{coins(r.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
