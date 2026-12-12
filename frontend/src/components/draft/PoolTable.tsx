import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { ArrowDown, Check, Lock, Plus, Search } from "lucide-react";
import { Button, Card, Input, SegmentedControl } from "../common";
import InjuryTag from "./InjuryTag";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import type { PoolPlayer } from "../../api/draft";
import type { DraftState } from "./useDraft";
import { matchup, mult, multTone, num, tipTime } from "./format";

type SortKey = "projected" | "avg" | "multiplier";
type Band = "all" | "stars" | "mid" | "value";

const PAGE = 30;

const BANDS: Record<Band, (m: number) => boolean> = {
  all: () => true,
  stars: (m) => m < 1.5,
  mid: (m) => m >= 1.5 && m < 2.2,
  value: (m) => m >= 2.2,
};

interface Props {
  draft: DraftState;
  gameFilter: string | null;
  tr: boolean;
}

/** The day's pool: search, multiplier band, sortable columns and an add button per player. */
export default function PoolTable({ draft, gameFilter, tr }: Props) {
  const { pool, gameById, gameState, inLineup, full, userId, pendingId, add } = draft;
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [band, setBand] = useState<Band>("all");
  const [sort, setSort] = useState<SortKey>("projected");
  const [shown, setShown] = useState(PAGE);

  const indexedPool = useMemo(
    () =>
      pool.map((p) => ({
        p,
        nameFold: p.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""),
        teamLow: p.team.toLowerCase(),
      })),
    [pool],
  );

  const rows = useMemo(() => {
    const q = deferredQuery
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "");
    const value = (p: PoolPlayer) => (sort === "avg" ? p.avg_fp : sort === "multiplier" ? p.multiplier : p.avg_fp * p.multiplier);
    return indexedPool
      .filter(
        ({ p, nameFold, teamLow }) =>
          (!gameFilter || p.game_id === gameFilter) &&
          BANDS[band](p.multiplier) &&
          (!q || nameFold.includes(q) || teamLow === q),
      )
      .map(({ p }) => p)
      .sort((a, b) => value(b) - value(a) || b.avg_fp - a.avg_fp);
  }, [indexedPool, gameFilter, band, deferredQuery, sort]);

  const maxProjected = useMemo(
    () => Math.max(1, ...pool.map((p) => p.avg_fp * p.multiplier)),
    [pool],
  );

  const header = (key: SortKey, label: string, className = "") => (
    <th className={`px-2 py-2.5 text-right font-medium ${className}`} aria-sort={sort === key ? "descending" : "none"}>
      <button
        type="button"
        onClick={() => startTransition(() => setSort(key))}
        className={`inline-flex items-center gap-1 rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
          sort === key ? "text-text-primary" : "hover:text-text-primary"
        }`}
      >
        {label}
        {sort === key && <ArrowDown size={12} strokeWidth={1.5} aria-hidden />}
      </button>
    </th>
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-text-primary">
          {tr ? "Oyuncu havuzu" : "Player pool"} <span className="text-sm font-normal tabular-nums text-text-tertiary">{rows.length}</span>
        </h2>
        <SegmentedControl
          ariaLabel={tr ? "Çarpan aralığı" : "Multiplier range"}
          value={band}
          onChange={(b) => {
            startTransition(() => {
              setBand(b);
              setShown(PAGE);
            });
          }}
          items={[
            { id: "all", label: tr ? "Tümü" : "All" },
            { id: "stars", label: tr ? "Yıldızlar" : "Stars" },
            { id: "mid", label: tr ? "Orta" : "Mid" },
            { id: "value", label: tr ? "Değer 2,2x+" : "Value 2.2x+" },
          ]}
        />
      </div>
      <Input
        placeholder={tr ? "Oyuncu veya takım ara" : "Search player or team"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE);
        }}
        leftIcon={<Search size={16} strokeWidth={1.5} />}
        aria-label={tr ? "Oyuncu veya takım ara" : "Search player or team"}
      />

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-auto" style={{ maxHeight: "min(74vh, 46rem)" }}>
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-sticky bg-background-secondary">
              <tr className="border-b border-border-light text-xs text-text-tertiary">
                <th className="px-4 py-2.5 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
                {header("avg", tr ? "Ort." : "Avg", "hidden sm:table-cell")}
                {header("multiplier", tr ? "Çarpan" : "Mult.")}
                {header("projected", tr ? "Beklenen" : "Projected", "hidden sm:table-cell")}
                <th className="w-14 py-2.5 pl-2 pr-4">
                  <span className="sr-only">{tr ? "Ekle" : "Add"}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-light">
              {rows.slice(0, shown).map((p) => {
                const game = gameById.get(p.game_id);
                const locked = gameState(p.game_id) !== "upcoming";
                const picked = inLineup.has(p.player_id);
                const projected = p.avg_fp * p.multiplier;
                return (
                  <tr key={p.player_id} className={`transition-colors ${picked ? "bg-accent-blue-50" : "hover:bg-background-tertiary"}`}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="relative shrink-0">
                          <PlayerPhoto playerId={p.player_id} name={p.name} size={40} />
                          <span className="absolute -bottom-1 -right-1 rounded-full bg-background-primary p-0.5">
                            <TeamLogo abbr={p.team} size={16} />
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-2 font-medium text-text-primary">
                            {p.name}
                            <InjuryTag injury={draft.injuryOf(p)} tr={tr} />
                          </p>
                          <p className="text-xs tabular-nums text-text-tertiary">
                            {p.team} {matchup(p.team, game)} · {game ? tipTime(game.start_utc, tr) : ""}
                            <span className="sm:hidden">
                              {" "}
                              · {tr ? "bekl." : "proj."} {num(projected, tr)}
                            </span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-2 py-2.5 text-right tabular-nums text-text-secondary sm:table-cell">{num(p.avg_fp, tr)}</td>
                    <td className={`px-2 py-2.5 text-right font-semibold tabular-nums ${multTone(p.multiplier)}`}>{mult(p.multiplier, tr)}</td>
                    <td className="hidden px-2 py-2.5 text-right sm:table-cell">
                      <div className="ml-auto w-20">
                        <p className="tabular-nums text-text-primary">{num(projected, tr)}</p>
                        <div className="mt-1 h-1 rounded-full bg-background-tertiary">
                          <div className="h-full rounded-full bg-accent-blue transition-all duration-300" style={{ width: `${(projected / maxProjected) * 100}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right">
                      {picked ? (
                        <span className="ml-auto flex h-10 w-10 items-center justify-center text-accent-blue sm:h-8 sm:w-8">
                          <Check size={16} strokeWidth={1.5} aria-label={tr ? "Kadroda" : "In lineup"} />
                        </span>
                      ) : locked ? (
                        <span className="ml-auto flex h-10 w-10 items-center justify-center text-text-tertiary sm:h-8 sm:w-8">
                          <Lock size={14} strokeWidth={1.5} aria-label={tr ? "Maç başladı" : "Game started"} />
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={pendingId === p.player_id || (Boolean(userId) && full)}
                          onClick={() => add(p)}
                          aria-label={tr ? `${p.name} ekle` : `Add ${p.name}`}
                          title={userId && full ? (tr ? "Kadro dolu" : "Lineup full") : undefined}
                          className="ml-auto flex h-10 w-10 items-center justify-center rounded border border-border bg-background-primary text-text-secondary transition-colors hover:border-accent-blue hover:text-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:w-8"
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
          {rows.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-text-secondary">{tr ? "Bu filtreye uyan oyuncu yok." : "No players match these filters."}</p>
          )}
        </div>
      </Card>
      {rows.length > shown && (
        <Button variant="secondary" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
          {tr ? `${rows.length - shown} oyuncu daha` : `${rows.length - shown} more players`}
        </Button>
      )}
    </section>
  );
}
