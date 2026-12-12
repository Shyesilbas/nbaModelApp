import { useEffect, useMemo, useState } from "react";
import { Medal } from "lucide-react";
import { Card, EmptyState, InlineError, PageHeader, SegmentedControl, Skeleton, Tabs } from "./common";
import { fetchCoinLeaderboard, type CoinRow } from "../api/pickem";
import { CURRENT_SEASON } from "../lib/constants";
import { useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";

type Scope = "week" | "season";
type GameFilter = "all" | "picks" | "draft" | "stat";

/** Monday of the current US week (game dates are US dates), as YYYY-MM-DD. */
function weekStart(): string {
  const us = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  us.setDate(us.getDate() - ((us.getDay() + 6) % 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

const SEASON_FROM = `${CURRENT_SEASON.slice(0, 4)}-09-01`;

function metricOf(row: CoinRow, game: GameFilter): number {
  if (game === "picks") return row.picks;
  if (game === "draft") return row.draft;
  if (game === "stat") return row.stat;
  return row.total;
}

/** Coins won across the three games (pick'em, daily draft, stat picks), overall or per game, this week or this season. */
export default function LeaderboardTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const myId = auth.session?.user.id;
  const [scope, setScope] = useState<Scope>("week");
  const [game, setGame] = useState<GameFilter>("all");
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
  const rows = useMemo(() => {
    const raw = board?.rows ?? [];
    const filtered =
      game === "all"
        ? raw
        : game === "picks"
          ? raw.filter((r) => r.settled_picks > 0 || r.picks !== 0)
          : game === "draft"
            ? raw.filter((r) => r.draft > 0)
            : raw.filter((r) => r.stat > 0);
    return [...filtered].sort((a, b) => metricOf(b, game) - metricOf(a, game) || a.display_name.localeCompare(b.display_name));
  }, [board, game]);

  const locale = tr ? "tr-TR" : "en-US";
  const coins = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString(locale)}`;
  const tone = (n: number) => (n > 0 ? "text-status-success-text" : n < 0 ? "text-status-error-text" : "text-text-tertiary");

  const counts = useMemo(() => {
    const raw = board?.rows ?? [];
    return {
      all: raw.length,
      picks: raw.filter((r) => r.settled_picks > 0 || r.picks !== 0).length,
      draft: raw.filter((r) => r.draft > 0).length,
      stat: raw.filter((r) => r.stat > 0).length,
    };
  }, [board]);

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

      <Tabs
        variant="underline"
        ariaLabel={tr ? "Oyun filtresi" : "Game filter"}
        activeKey={game}
        onChange={setGame}
        items={[
          { id: "all", label: tr ? "Genel" : "Overall", count: board ? counts.all : undefined },
          { id: "picks", label: tr ? "Tahmin Oyunu" : "Prediction Game", count: board ? counts.picks : undefined },
          { id: "draft", label: tr ? "Günlük Draft" : "Daily Draft", count: board ? counts.draft : undefined },
          { id: "stat", label: tr ? "İstatistik Tahmini" : "Stat Picks", count: board ? counts.stat : undefined },
        ]}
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
      ) : rows.length === 0 ? (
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
                {game === "all" && (
                  <>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                      {tr ? "Tahmin" : "Picks"}
                    </th>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                      Draft
                    </th>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                      {tr ? "İstatistik" : "Stats"}
                    </th>
                  </>
                )}
                {game === "picks" && (
                  <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                    {tr ? "Sonuçlanan" : "Settled"}
                  </th>
                )}
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {tr ? "Kazanılan" : "Won"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {rows.map((r) => {
                const value = metricOf(r, game);
                // Equal totals share a rank.
                const rank = rows.filter((x) => metricOf(x, game) > value).length + 1;
                const isMe = r.user_id === myId;
                const rankTone =
                  rank === 1 ? "font-semibold text-accent-blue" : rank <= 3 ? "font-semibold text-text-primary" : "text-text-tertiary";
                return (
                  <tr key={r.user_id} className={isMe ? "bg-accent-blue-50" : undefined}>
                    <td className={`px-4 py-2.5 tabular-nums ${rankTone}`}>{rank}</td>
                    <td className="px-3 py-2.5">
                      <span className={`font-medium ${isMe ? "text-accent-blue-800" : "text-text-primary"}`}>{r.display_name}</span>
                      {isMe && <span className="ml-2 text-xs text-text-tertiary">{tr ? "sen" : "you"}</span>}
                      {game === "all" && (
                        <span className="block text-xs tabular-nums text-text-tertiary sm:hidden">
                          {tr ? "Tahmin" : "Picks"} {coins(r.picks)} · Draft {coins(r.draft)} · {tr ? "İstatistik" : "Stats"} {coins(r.stat)}
                        </span>
                      )}
                      {game === "picks" && (
                        <span className="block text-xs tabular-nums text-text-tertiary sm:hidden">
                          {r.settled_picks.toLocaleString(locale)} {tr ? "tahmin" : "picks"}
                        </span>
                      )}
                    </td>
                    {game === "all" && (
                      <>
                        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.picks)}`}>{coins(r.picks)}</td>
                        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.draft)}`}>{coins(r.draft)}</td>
                        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${tone(r.stat)}`}>{coins(r.stat)}</td>
                      </>
                    )}
                    {game === "picks" && (
                      <td className="hidden px-3 py-2.5 text-right tabular-nums text-text-secondary sm:table-cell">
                        {r.settled_picks.toLocaleString(locale)}
                      </td>
                    )}
                    <td className={`px-4 py-2.5 text-right font-semibold tabular-nums ${tone(value)}`}>{coins(value)}</td>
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
