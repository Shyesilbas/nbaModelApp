import { useEffect, useState } from "react";
import { Lock, Plus, Search, Users, X } from "lucide-react";
import { Button, Card, EmptyState, InlineError, Input, PageHeader, Select, Skeleton, Tabs } from "./common";
import PlayerPhoto from "./PlayerPhoto";
import {
  addToLineup,
  fetchDraftDay,
  fetchDraftLeaderboard,
  fetchMyLineup,
  fetchScores,
  removeFromLineup,
  scoreKey,
  type DraftEntry,
  type DraftGame,
  type DraftLeaderRow,
  type PoolPlayer,
  type ScoreMap,
} from "../api/draft";
import { openSignIn, useAuth } from "../lib/auth";
import { useLanguage } from "../context/useLanguage";

const LINEUP_SIZE = 5;
const PAGE = 40;
const REFRESH_MS = 120_000;

type DayKey = "today" | "tomorrow";
type SortKey = "expected" | "avg" | "multiplier";

/** US Eastern game date, `offset` days from today, as YYYY-MM-DD. */
function usDate(offset: number): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ERRORS: Record<string, [string, string]> = {
  started: ["Bu oyuncunun maçı başladı.", "This player's game has started."],
  full: ["Kadron dolu (5 oyuncu).", "Your lineup is full (5 players)."],
  pool: ["Bu oyuncu bugünün havuzunda değil.", "This player is not in today's pool."],
  exists: ["Bu oyuncu zaten kadronda.", "This player is already in your lineup."],
  locked: ["Maçı başladığı için çıkarılamaz.", "Locked: his game has started."],
};

interface DayData {
  key: string;
  pool: PoolPlayer[];
  games: DraftGame[];
  error: string | null;
}

/** Daily draft: 5 players, ESPN fantasy points times a frozen multiplier, each locked at his tip-off. */
export default function DraftTab() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;
  const [dayKey, setDayKey] = useState<DayKey>("today");
  // Until the user picks a day, a day without a pool (no games today) moves on to tomorrow.
  const [dayChosen, setDayChosen] = useState(false);
  const day = usDate(dayKey === "today" ? 0 : 1);
  const [reloadKey, setReloadKey] = useState(0);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<DayData | null>(null);
  const [lineup, setLineup] = useState<{ key: string; entries: DraftEntry[] } | null>(null);
  const [scores, setScores] = useState<{ key: string; scores: ScoreMap; board: DraftLeaderRow[]; at: number } | null>(null);
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("");
  const [sort, setSort] = useState<SortKey>("expected");
  const [shown, setShown] = useState(PAGE);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dataKey = `${day}|${reloadKey}`;
  const lineupKey = userId ? `${userId}|${day}|${reloadKey}` : null;
  const scoresKey = `${day}|${tick}|${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    fetchDraftDay(day).then(
      (d) => {
        if (cancelled) return;
        setData({ key: dataKey, ...d, error: null });
        if (!dayChosen && dayKey === "today" && d.pool.length === 0) setDayKey("tomorrow");
      },
      (err) => !cancelled && setData({ key: dataKey, pool: [], games: [], error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [dataKey, day, dayChosen, dayKey]);

  useEffect(() => {
    if (!lineupKey || !userId) return;
    let cancelled = false;
    fetchMyLineup(userId, day).then(
      (entries) => !cancelled && setLineup({ key: lineupKey, entries }),
      () => !cancelled && setLineup({ key: lineupKey, entries: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [lineupKey, userId, day]);

  const current = data?.key === dataKey ? data : null;
  const gameIds = (current?.games ?? []).map((g) => g.game_id).join(",");

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchScores(gameIds ? gameIds.split(",") : []), fetchDraftLeaderboard(day)]).then(
      ([s, board]) => !cancelled && setScores({ key: scoresKey, scores: s, board, at: Date.now() }),
      () => !cancelled && setScores({ key: scoresKey, scores: {}, board: [], at: Date.now() }),
    );
    return () => {
      cancelled = true;
    };
  }, [scoresKey, gameIds, day]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setTick((t) => t + 1);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const fmt = (n: number, digits = 0) =>
    n.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const timeFmt = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const dayFmt = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" });

  const now = scores?.at ?? 0;
  const gameById = new Map((current?.games ?? []).map((g) => [g.game_id, g]));
  const started = (gameId: string) => {
    const g = gameById.get(gameId);
    return g ? Date.parse(g.start_utc) <= now : false;
  };
  const opponent = (p: { team: string; game_id: string }) => {
    const g = gameById.get(p.game_id);
    if (!g) return "";
    return g.home === p.team ? `vs ${g.away}` : `@ ${g.home}`;
  };
  const tipText = (gameId: string) => {
    const g = gameById.get(gameId);
    return g ? timeFmt.format(new Date(g.start_utc)) : "";
  };
  const scoreMap = scores?.scores ?? {};
  const pointsOf = (gameId: string, playerId: number) => scoreMap[scoreKey(gameId, playerId)];

  const entries = lineup?.key === lineupKey ? lineup.entries : [];
  const poolById = new Map((current?.pool ?? []).map((p) => [p.player_id, p]));
  const inLineup = new Set(entries.map((e) => e.player_id));
  const full = entries.length >= LINEUP_SIZE;
  const total = entries.reduce((sum, e) => {
    const s = pointsOf(e.game_id, e.player_id);
    return sum + (s ? s.fp * e.multiplier : 0);
  }, 0);

  const add = async (p: PoolPlayer) => {
    if (!userId) {
      openSignIn();
      return;
    }
    setError(null);
    setPendingId(p.player_id);
    try {
      const entry = await addToLineup(userId, day, p.player_id);
      setLineup({ key: lineupKey ?? "", entries: [...entries, entry] });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingId(null);
    }
  };

  const remove = async (e: DraftEntry) => {
    if (!userId) return;
    setError(null);
    setPendingId(e.player_id);
    try {
      const removed = await removeFromLineup(userId, day, e.player_id);
      if (removed) setLineup({ key: lineupKey ?? "", entries: entries.filter((x) => x.player_id !== e.player_id) });
      else setError("locked");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingId(null);
    }
  };

  const teams = Array.from(new Set((current?.pool ?? []).map((p) => p.team))).sort();
  const q = query.trim().toLowerCase();
  const pool = (current?.pool ?? [])
    .filter((p) => (!team || p.team === team) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) =>
      sort === "avg"
        ? b.avg_fp - a.avg_fp
        : sort === "multiplier"
          ? b.multiplier - a.multiplier || b.avg_fp - a.avg_fp
          : b.avg_fp * b.multiplier - a.avg_fp * a.multiplier,
    );
  const board = [...(scores?.board ?? [])].sort((a, b) => b.points - a.points || a.display_name.localeCompare(b.display_name));
  const errorText = error ? (ERRORS[error] ? ERRORS[error][tr ? 0 : 1] : error) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr ? "Günlük Draft" : "Daily Draft"}
        subtitle={
          tr
            ? "Günün maçlarından pozisyon fark etmeksizin 5 oyuncu seç. Puan = ESPN fantezi puanı x çarpan. Her oyuncu kendi maçı başlayınca kilitlenir; başlamamış olanları değiştirebilirsin."
            : "Pick 5 players of any position from the day's games. Points = ESPN fantasy points x multiplier. Each player locks at his own tip-off; the others can still be swapped."
        }
        actions={
          !userId && auth.ready ? (
            <Button variant="primary" size="sm" onClick={() => openSignIn()}>
              {tr ? "Giriş yap ve katıl" : "Sign in to play"}
            </Button>
          ) : undefined
        }
      />

      <Tabs
        variant="segmented"
        ariaLabel={tr ? "Gün" : "Day"}
        activeKey={dayKey}
        onChange={(k) => {
          setDayKey(k);
          setDayChosen(true);
          setShown(PAGE);
          setError(null);
        }}
        items={[
          { id: "today", label: `${tr ? "Bugün" : "Today"} · ${dayFmt.format(new Date(usDate(0) + "T12:00:00Z"))}` },
          { id: "tomorrow", label: `${tr ? "Yarın" : "Tomorrow"} · ${dayFmt.format(new Date(usDate(1) + "T12:00:00Z"))}` },
        ]}
      />

      {!current ? (
        <Card padding="none">
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      ) : current.error ? (
        <InlineError
          title={tr ? "Draft yüklenemedi" : "Draft failed to load"}
          message={current.error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : current.pool.length === 0 ? (
        <EmptyState
          icon={<Users size={20} strokeWidth={1.5} />}
          title={tr ? "Bu gün için oyuncu havuzu yok" : "No player pool for this day"}
          description={
            tr
              ? "Bu tarihte maç yok ya da havuz henüz hazırlanmadı. Havuz her sabah bugün ve yarın için kurulur."
              : "There are no games on this date or the pool is not ready yet. Pools are built every morning for today and tomorrow."
          }
        />
      ) : (
        <>
          {userId && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">
                  {tr ? "Kadrom" : "My lineup"}{" "}
                  <span className="text-sm font-normal tabular-nums text-text-secondary">
                    {entries.length}/{LINEUP_SIZE}
                  </span>
                </h2>
                <p className="text-sm text-text-secondary">
                  {tr ? "Toplam" : "Total"}{" "}
                  <span className="text-base font-semibold tabular-nums text-accent-blue">{fmt(total, 1)}</span>
                </p>
              </div>
              <Card padding="none">
                <ul className="divide-y divide-border-light">
                  {Array.from({ length: LINEUP_SIZE }, (_, i) => {
                    const e = entries[i];
                    if (!e) {
                      return (
                        <li key={`empty-${i}`} className="px-4 py-3 text-sm text-text-tertiary">
                          {tr ? "Boş — aşağıdaki havuzdan bir oyuncu ekle" : "Empty — add a player from the pool below"}
                        </li>
                      );
                    }
                    const p = poolById.get(e.player_id);
                    const name = p?.name ?? String(e.player_id);
                    const locked = started(e.game_id);
                    const s = pointsOf(e.game_id, e.player_id);
                    return (
                      <li key={e.player_id} className="flex items-center gap-3 px-4 py-2.5">
                        <PlayerPhoto playerId={e.player_id} name={name} size={36} className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-text-primary">{name}</p>
                          <p className="text-xs tabular-nums text-text-secondary">
                            {p ? `${p.team} ${opponent(p)}` : ""} · {tipText(e.game_id)} · {fmt(e.multiplier, 1)}x
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {s ? (
                            <>
                              <p className="text-sm font-semibold tabular-nums text-text-primary">{fmt(s.fp * e.multiplier, 1)}</p>
                              <p className="text-xs tabular-nums text-text-secondary">
                                {fmt(s.fp, 0)} FP{s.final ? "" : tr ? " · canlı" : " · live"}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-text-tertiary">{locked ? (tr ? "Puan bekleniyor" : "Awaiting points") : "-"}</p>
                          )}
                        </div>
                        {locked ? (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center text-text-tertiary sm:h-8 sm:w-8" title={tr ? "Kilitli" : "Locked"}>
                            <Lock size={14} strokeWidth={1.5} aria-label={tr ? "Kilitli" : "Locked"} />
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={pendingId === e.player_id}
                            onClick={() => remove(e)}
                            aria-label={tr ? `${name} çıkar` : `Remove ${name}`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-text-secondary transition-colors hover:bg-background-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8 sm:w-8"
                          >
                            <X size={16} strokeWidth={1.5} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </section>
          )}

          {errorText && <p className="text-sm text-status-error-text">{errorText}</p>}

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-text-primary">{tr ? "Oyuncu havuzu" : "Player pool"}</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Input
                placeholder={tr ? "Oyuncu ara" : "Search players"}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(PAGE);
                }}
                leftIcon={<Search size={16} strokeWidth={1.5} />}
                aria-label={tr ? "Oyuncu ara" : "Search players"}
              />
              <Select
                aria-label={tr ? "Takım" : "Team"}
                value={team}
                onChange={(e) => {
                  setTeam(e.target.value);
                  setShown(PAGE);
                }}
                options={[{ value: "", label: tr ? "Tüm takımlar" : "All teams" }, ...teams.map((t) => ({ value: t, label: t }))]}
              />
              <Select
                aria-label={tr ? "Sıralama" : "Sort"}
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                options={[
                  { value: "expected", label: tr ? "Beklenen puana göre" : "By expected points" },
                  { value: "avg", label: tr ? "Ortalamaya göre" : "By average" },
                  { value: "multiplier", label: tr ? "Çarpana göre" : "By multiplier" },
                ]}
              />
            </div>
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border-light text-xs text-text-secondary">
                    <th className="px-4 py-2.5 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
                    <th className="hidden px-2 py-2.5 text-right font-medium sm:table-cell" title={tr ? "Son 15 maç ESPN fantezi ortalaması" : "ESPN fantasy average, last 15 games"}>
                      {tr ? "Ort." : "Avg"}
                    </th>
                    <th className="px-2 py-2.5 text-right font-medium">{tr ? "Çarpan" : "Mult."}</th>
                    <th className="hidden px-2 py-2.5 text-right font-medium sm:table-cell">{tr ? "Beklenen" : "Expected"}</th>
                    <th className="w-14 py-2.5 pl-2 pr-4" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-light">
                  {pool.slice(0, shown).map((p) => {
                    const isStarted = started(p.game_id);
                    const picked = inLineup.has(p.player_id);
                    return (
                      <tr key={p.player_id} className={picked ? "bg-accent-blue-50" : undefined}>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2.5">
                            <PlayerPhoto playerId={p.player_id} name={p.name} size={32} className="shrink-0" />
                            <div className="min-w-0">
                              <p className="font-medium text-text-primary">{p.name}</p>
                              <p className="text-xs tabular-nums text-text-secondary">
                                {p.team} {opponent(p)} · {tipText(p.game_id)}
                                <span className="sm:hidden"> · {tr ? "ort." : "avg"} {fmt(p.avg_fp, 1)}</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-2 py-2 text-right tabular-nums text-text-secondary sm:table-cell">{fmt(p.avg_fp, 1)}</td>
                        <td className="px-2 py-2 text-right font-medium tabular-nums text-text-primary">{fmt(p.multiplier, 1)}x</td>
                        <td className="hidden px-2 py-2 text-right tabular-nums text-text-secondary sm:table-cell">{fmt(p.avg_fp * p.multiplier, 1)}</td>
                        <td className="py-2 pl-2 pr-4 text-right">
                          {isStarted ? (
                            <Lock size={14} strokeWidth={1.5} className="ml-auto text-text-tertiary" aria-label={tr ? "Maç başladı" : "Game started"} />
                          ) : picked ? (
                            <span className="text-xs font-medium text-accent-blue">{tr ? "Kadroda" : "In lineup"}</span>
                          ) : (
                            <button
                              type="button"
                              disabled={pendingId === p.player_id || (Boolean(userId) && full)}
                              onClick={() => add(p)}
                              aria-label={tr ? `${p.name} ekle` : `Add ${p.name}`}
                              className="ml-auto flex h-10 w-10 items-center justify-center rounded-sm border border-border text-text-secondary transition-colors hover:border-card-border-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8 sm:w-8"
                            >
                              <Plus size={16} strokeWidth={1.5} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {pool.length === 0 && (
                <p className="px-4 py-6 text-center text-sm text-text-secondary">{tr ? "Aramaya uyan oyuncu yok." : "No players match."}</p>
              )}
            </Card>
            {pool.length > shown && (
              <Button variant="secondary" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                {tr ? `Daha fazla (${pool.length - shown})` : `Show more (${pool.length - shown})`}
              </Button>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold text-text-primary">{tr ? "Günün sıralaması" : "Today's standings"}</h2>
            {board.length === 0 ? (
              <EmptyState
                compact
                icon={<Users size={20} strokeWidth={1.5} />}
                title={tr ? "Henüz sıralama yok" : "No standings yet"}
                description={
                  tr
                    ? "Kadrolar maçlar başladıkça görünür ve puanlar maç sırasında 10 dakikada bir güncellenir."
                    : "Lineups appear as games start; points update every 10 minutes during games."
                }
              />
            ) : (
              <Card padding="none" className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-light text-xs text-text-secondary">
                      <th className="w-10 px-4 py-2.5 text-left font-medium">#</th>
                      <th className="px-2 py-2.5 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
                      <th className="px-2 py-2.5 text-right font-medium">{tr ? "Puanlanan" : "Scored"}</th>
                      <th className="px-4 py-2.5 text-right font-medium">{tr ? "Puan" : "Points"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-light">
                    {board.map((r, i) => (
                      <tr key={r.user_id} className={r.user_id === userId ? "bg-accent-blue-50" : undefined}>
                        <td className="px-4 py-2.5 tabular-nums text-text-secondary">{i + 1}</td>
                        <td className="px-2 py-2.5 font-medium text-text-primary">{r.display_name}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-text-secondary">
                          {r.scored}/{LINEUP_SIZE}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-text-primary">{fmt(r.points, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
