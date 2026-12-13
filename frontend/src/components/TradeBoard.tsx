import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Search, X } from "lucide-react";
import TeamLogo from "./TeamLogo";
import PlayerPhoto from "./PlayerPhoto";
import { Button, Card, DatePicker, EmptyState, InlineError, Select, Skeleton, ShareButton } from "./common";
import { loadPrivateApi } from "../lib/dataCache";
import { TEAM_NAME_BY_ABBR, type NbaTeamAbbr } from "../lib/nbaTeams";
import { useLanguage } from "../context/useLanguage";

interface TradeSide {
  team: string;
  from: string[];
  players: { id: number; name: string; pos: string | null; impact: number | null }[];
  assets: string[];
}

interface Trade {
  kind: "trade";
  id: string;
  date: string;
  sides: TradeSide[];
}

interface Move {
  kind: "move";
  id: string;
  date: string;
  player: { id: number; name: string; impact: number | null };
  teams: string;
  how: string;
}

type Event = Trade | Move;

type Tier = "cornerstone" | "costar" | "starter" | "rotation";
const TIERS: { id: Tier; label: string; tr: string; min: number }[] = [
  { id: "cornerstone", label: "Franchise Cornerstone", tr: "Takımın direği", min: 45 },
  { id: "costar", label: "All-Star / Co-Star", tr: "Yıldız oyuncu", min: 32 },
  { id: "starter", label: "Key Starter", tr: "Kilit ilk beş", min: 22 },
  { id: "rotation", label: "Rotation Piece", tr: "Rotasyon oyuncusu", min: -Infinity },
];
const tierOf = (impact: number | null | undefined) => TIERS.find((t) => (impact ?? 0) >= t.min)!;

function TierTag({ impact }: { impact: number | null | undefined }) {
  const { language } = useLanguage();
  if (impact == null) return null;
  const tier = tierOf(impact);
  return (
    <span className="text-xs font-medium text-text-secondary">
      {language === "tr" ? tier.tr : tier.label} · <span className="tabular-nums">{impact.toFixed(1)}</span>
    </span>
  );
}

// NBA seasons run July to June, so July onward belongs to the season starting that year.
const seasonOf = (iso: string) => {
  const y = Number(iso.slice(0, 4));
  const start = Number(iso.slice(5, 7)) >= 7 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
};

const POS_LABEL: Record<string, { tr: string; en: string }> = {
  guard: { tr: "Guard", en: "Guard" },
  forward: { tr: "Forvet", en: "Forward" },
  center: { tr: "Pivot", en: "Center" },
};

const HOW_TR: Record<string, string> = {
  "Claimed on waivers": "Waiver'dan alındı",
  "Contract converted": "Sözleşme dönüştürüldü",
  Signed: "İmzalandı",
  Waived: "Serbest bırakıldı",
};

const formatMoveHow = (how: string, tr: boolean) => {
  if (!tr) return how;
  for (const [prefix, trLabel] of Object.entries(HOW_TR)) {
    if (how.startsWith(prefix)) {
      return `${trLabel}${how.slice(prefix.length)}`;
    }
  }
  return how;
};

const teamName = (abbr: string) => TEAM_NAME_BY_ABBR[abbr as NbaTeamAbbr] ?? abbr;
const posLabel = (pos: string | null, tr: boolean) =>
  pos
    ? pos
        .split("-")
        .map((p) => POS_LABEL[p.toLowerCase()]?.[tr ? "tr" : "en"] ?? p)
        .join("-")
    : null;

function SideColumn({
  side,
  onSelectPlayer,
  onSelectTeam,
}: {
  side: TradeSide;
  onSelectPlayer?: (playerId: number) => void;
  onSelectTeam?: (abbr: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const resolvedTeam = teamName(side.team);

  return (
    <div className="flex min-w-0 flex-col gap-2 p-3 sm:p-4">
      <div className="flex items-center gap-3">
        <TeamLogo abbr={side.team} name={resolvedTeam} size={32} />
        <div className="min-w-0">
          {onSelectTeam ? (
            <button
              type="button"
              onClick={() => onSelectTeam(side.team)}
              className="cursor-pointer truncate text-left text-sm font-semibold text-text-primary transition-colors hover:text-accent-blue hover:underline"
            >
              {resolvedTeam}
            </button>
          ) : (
            <p className="truncate text-sm font-semibold text-text-primary">{resolvedTeam}</p>
          )}
          <p className="text-xs text-text-secondary">
            {tr ? `${side.from.join(", ")} takımından alıyor` : `Acquires from ${side.from.join(", ")}`}
          </p>
        </div>
      </div>
      <ul className="flex flex-col">
        {side.players.map((p) => {
          const pPos = posLabel(p.pos, tr);
          return (
            <li
              key={p.id}
              className="flex items-center gap-3 border-t border-border-light py-1.5 first:border-t-0"
            >
              <PlayerPhoto playerId={p.id} name={p.name} size={32} className="shrink-0" />
              <div className="min-w-0 flex-1">
                {onSelectPlayer ? (
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(p.id)}
                    className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold text-text-primary transition-colors hover:text-accent-blue hover:underline"
                  >
                    {p.name}
                  </button>
                ) : (
                  <p className="truncate text-sm font-semibold text-text-primary">{p.name}</p>
                )}
                {pPos && <p className="text-xs text-text-secondary">{pPos}</p>}
              </div>
              <span className="ml-auto hidden shrink-0 lg:block">
                <TierTag impact={p.impact} />
              </span>
            </li>
          );
        })}
      </ul>
      {side.assets.length > 0 && (
        <p className="border-t border-border-light pt-2 text-xs text-text-secondary">
          + {side.assets.join(", ")}
        </p>
      )}
    </div>
  );
}

function TradeCard({
  trade,
  onSelectPlayer,
  onSelectTeam,
}: {
  trade: Trade;
  onSelectPlayer?: (playerId: number) => void;
  onSelectTeam?: (abbr: string) => void;
}) {
  const { language, formatDate } = useLanguage();
  const count = trade.sides.reduce((n, s) => n + s.players.length, 0);
  const tr = language === "tr";
  return (
    <Card padding="none" className="overflow-hidden transition-colors hover:border-card-border-hover">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          {trade.sides.map((s, i) => (
            <span key={s.team} className="flex items-center gap-2">
              {i > 0 && <ArrowRightLeft size={15} strokeWidth={1.5} className="text-text-muted" aria-hidden="true" />}
              <span>{s.team}</span>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs text-text-secondary">
          <span className="tabular-nums">{formatDate(trade.date)}</span>
          <span className="font-medium tabular-nums">
            {count} {tr ? "oyuncu" : count === 1 ? "player" : "players"}
          </span>
          <ShareButton
            compact
            className="h-7 px-2"
            getPayload={() => ({
              kind: "trade",
              dateLabel: formatDate(trade.date),
              sides: trade.sides.map((s) => ({
                team: s.team,
                teamName: TEAM_NAME_BY_ABBR[s.team as NbaTeamAbbr] || s.team,
                players: s.players.map((pl) => ({ playerId: pl.id, name: pl.name })),
                assets: s.assets,
              })),
            })}
          />
        </div>
      </div>
      <div
        className={`grid divide-y divide-border-light sm:divide-y-0 sm:divide-x ${
          trade.sides.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"
        }`}
      >
        {trade.sides.map((s) => (
          <SideColumn
            key={s.team}
            side={s}
            onSelectPlayer={onSelectPlayer}
            onSelectTeam={onSelectTeam}
          />
        ))}
      </div>
    </Card>
  );
}

function MovesCard({
  moves,
  onSelectPlayer,
}: {
  moves: Move[];
  onSelectPlayer?: (playerId: number) => void;
}) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  if (moves.length === 0) return null;

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border-light px-4 py-2.5 text-sm">
        <span className="font-semibold text-text-primary">{t.trades.offRosterMoves}</span>
        <span className="text-xs tabular-nums text-text-secondary">{formatDate(moves[0].date)}</span>
      </div>
      <ul className="px-4">
        {moves.map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-center gap-3 border-t border-border-light py-2 first:border-t-0"
          >
            <PlayerPhoto playerId={m.player.id} name={m.player.name} size={32} className="shrink-0" />
            <div className="min-w-0 flex-1">
              {onSelectPlayer ? (
                <button
                  type="button"
                  onClick={() => onSelectPlayer(m.player.id)}
                  className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold text-text-primary transition-colors hover:text-accent-blue hover:underline"
                >
                  {m.player.name}
                </button>
              ) : (
                <p className="truncate text-sm font-semibold text-text-primary">{m.player.name}</p>
              )}
              <p className="text-xs text-text-secondary">
                {m.teams.split(", ").join(" → ")} · {formatMoveHow(m.how, tr)}
              </p>
            </div>
            <div className="w-full pl-11 sm:w-auto sm:pl-0">
              <TierTag impact={m.player.impact} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TradesSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={label}>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-56 rounded" />
        <Skeleton className="h-9 w-28 rounded" />
        <Skeleton className="h-9 w-48 rounded" />
        <Skeleton className="h-9 w-40 rounded" />
      </div>
      <Skeleton className="h-44 w-full rounded" />
      <Skeleton className="h-44 w-full rounded" />
    </div>
  );
}

const PAGE = 20;
const DEFAULT_TRADE_ERROR = "__TRADE_LOAD_ERROR__";

function matchesQuery(e: Event, q: string): boolean {
  const teamMatches = (abbr: string) => {
    const clean = abbr.trim();
    if (!clean) return false;
    if (clean.toLowerCase().includes(q)) return true;
    const full = TEAM_NAME_BY_ABBR[clean as NbaTeamAbbr];
    return full ? full.toLowerCase().includes(q) : false;
  };
  if (e.kind === "trade") {
    return e.sides.some(
      (s) =>
        teamMatches(s.team) ||
        s.from.some(teamMatches) ||
        s.players.some((p) => p.name.toLowerCase().includes(q))
    );
  }
  return (
    e.player.name.toLowerCase().includes(q) ||
    e.teams.split(",").some((part) => teamMatches(part))
  );
}

export default function TradeBoard({
  onSelectPlayer,
  onSelectTeam,
}: {
  onSelectPlayer?: (playerId: number) => void;
  onSelectTeam?: (abbr: string) => void;
} = {}) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{ key: number; data?: Event[]; error?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [seasonChoice, setSeasonChoice] = useState<string | null>(null);
  const [dateChoice, setDateChoice] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let active = true;
    loadPrivateApi<Event[]>("/frontend-data-api/trades")
      .then((data) => {
        if (!active) return;
        setResult({ key: reloadKey, data: data ?? [] });
      })
      .catch((e: unknown) => {
        if (!active) return;
        setResult({
          key: reloadKey,
          error: e instanceof Error && e.message ? e.message : DEFAULT_TRADE_ERROR,
        });
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const loading = result?.key !== reloadKey;
  const events = useMemo(() => (result?.key === reloadKey ? (result.data ?? []) : []), [result, reloadKey]);
  const rawError = result?.key === reloadKey ? result.error : undefined;
  const error =
    rawError === DEFAULT_TRADE_ERROR
      ? tr
        ? "Takas ve kadro hareketleri yüklenemedi."
        : "Failed to load trade and roster move data."
      : rawError;

  const seasons = useMemo(
    () => [...new Set(events.map((e) => seasonOf(e.date)))].sort((a, b) => b.localeCompare(a)),
    [events]
  );

  const season = seasonChoice && seasons.includes(seasonChoice) ? seasonChoice : (seasons[0] ?? "");
  const normalizedQuery = query.trim().toLowerCase();

  // Base events in the selected season (used for the date picker before search narrows/expands).
  const seasonEvents = useMemo(
    () => events.filter((e) => !season || seasonOf(e.date) === season),
    [events, season]
  );

  const dates = useMemo(() => [...new Set(seasonEvents.map((e) => e.date))].sort(), [seasonEvents]);
  const countsByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of seasonEvents) {
      counts[e.date] = (counts[e.date] ?? 0) + 1;
    }
    return counts;
  }, [seasonEvents]);

  const latest = dates[dates.length - 1] ?? "";
  const date = dateChoice && dates.includes(dateChoice) ? dateChoice : latest;

  // When searching, check the current date first; if empty there, search across all dates in the season (and all seasons if needed).
  const searchState = useMemo(() => {
    if (!normalizedQuery) {
      return { list: seasonEvents, acrossAllDates: false };
    }
    const inSeason = seasonEvents.filter((e) => matchesQuery(e, normalizedQuery));
    const onDate = inSeason.filter((e) => e.date === date);
    if (onDate.length > 0) {
      return { list: inSeason, acrossAllDates: false };
    }
    if (inSeason.length > 0) {
      return { list: inSeason, acrossAllDates: true };
    }
    const acrossAllSeasons = events.filter((e) => matchesQuery(e, normalizedQuery));
    return { list: acrossAllSeasons, acrossAllDates: true };
  }, [normalizedQuery, seasonEvents, events, date]);

  const visible = searchState.list;
  const listAllDates = searchState.acrossAllDates;

  const todays = useMemo(
    () =>
      listAllDates
        ? [...visible].sort((x, y) => y.date.localeCompare(x.date)).slice(0, shown)
        : visible.filter((e) => e.date === date),
    [listAllDates, visible, shown, date]
  );
  const todayTrades = todays.filter((e): e is Trade => e.kind === "trade");
  const todayMoves = todays.filter((e): e is Move => e.kind === "move");

  const summary = listAllDates
    ? tr
      ? `${visible.length} kayıt · tüm tarihler`
      : `${visible.length} entries · all dates`
    : todays.length
      ? tr
        ? `${todayTrades.length} takas · ${todayMoves.length} kadro dışı`
        : `${todayTrades.length} trades · ${todayMoves.length} moves`
      : tr
        ? "Kayıt yok"
        : "No records";

  const resetFilters = () => {
    setQuery("");
    setDateChoice(null);
    setShown(PAGE);
  };

  return (
    <div className="space-y-4">
      <h1 className="sr-only">{t.trades.title}</h1>

      {loading ? (
        <TradesSkeleton label={t.trades.loading} />
      ) : error ? (
        <InlineError
          title={t.common.loadFailed}
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<ArrowRightLeft size={24} strokeWidth={1.5} />}
          title={t.common.noData}
          description={tr ? "Kayıtlı takas veya kadro hareketi bulunmuyor." : "No recorded trades or roster moves found."}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {dates.length > 0 && (
              <div className="flex items-center gap-1.5">
                <DatePicker
                  dates={dates}
                  value={date}
                  onChange={setDateChoice}
                  counts={countsByDate}
                  countLabel={tr ? "kayıt" : "moves"}
                  formatDate={formatDate}
                  order="desc"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDateChoice(latest)}
                  disabled={!latest || date === latest}
                  className="h-9 px-3"
                >
                  {tr ? "Son" : "Latest"}
                </Button>
              </div>
            )}

            {seasons.length > 0 && (
              <div className="w-28">
                <Select
                  aria-label={t.common.season}
                  value={season}
                  onChange={(e) => {
                    setSeasonChoice(e.target.value);
                    setDateChoice(null);
                    setShown(PAGE);
                  }}
                  className="h-9 tabular-nums"
                >
                  {seasons.map((sn) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="relative min-w-44 flex-1 sm:max-w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(PAGE);
                }}
                placeholder={tr ? "Oyuncu veya takım ara" : "Search player or team"}
                aria-label={tr ? "Oyuncu veya takım ara" : "Search player or team"}
                className="h-9 w-full rounded border border-border-light bg-background-primary pl-8 pr-7 text-xs text-text-primary shadow-sm outline-none transition-colors placeholder:text-text-muted hover:border-card-border-hover focus:border-border-focus"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setShown(PAGE);
                  }}
                  aria-label={t.common.clearFilters}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-secondary transition-colors hover:text-text-primary"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <span className="ml-auto text-xs tabular-nums text-text-tertiary">{summary}</span>
          </div>

          {todays.length > 0 ? (
            listAllDates ? (
              <div className="flex flex-col gap-3">
                {todays.map((e) =>
                  e.kind === "trade" ? (
                    <TradeCard
                      key={e.id}
                      trade={e}
                      onSelectPlayer={onSelectPlayer}
                      onSelectTeam={onSelectTeam}
                    />
                  ) : (
                    <MovesCard key={e.id} moves={[e]} onSelectPlayer={onSelectPlayer} />
                  )
                )}
                {shown < visible.length && (
                  <Button
                    variant="secondary"
                    onClick={() => setShown((n) => n + PAGE)}
                    className="self-center"
                  >
                    {tr
                      ? `Daha fazla göster (${visible.length - shown})`
                      : `Show more (${visible.length - shown})`}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {todayTrades.map((trd) => (
                  <TradeCard
                    key={trd.id}
                    trade={trd}
                    onSelectPlayer={onSelectPlayer}
                    onSelectTeam={onSelectTeam}
                  />
                ))}
                {todayMoves.length > 0 && (
                  <MovesCard moves={todayMoves} onSelectPlayer={onSelectPlayer} />
                )}
              </div>
            )
          ) : (
            <EmptyState
              icon={<ArrowRightLeft size={24} strokeWidth={1.5} />}
              title={tr ? "Kayıt bulunamadı" : "No matching records"}
              description={
                tr
                  ? "Seçili sezon ve filtreler için takas veya kadro hareketi bulunmuyor."
                  : "No trades or roster moves match the active season and filters."
              }
              actionLabel={t.common.clearFilters}
              onAction={resetFilters}
            />
          )}
        </>
      )}
    </div>
  );
}
