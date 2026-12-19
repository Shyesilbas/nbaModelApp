import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Layers, ListChecks } from "lucide-react";
import { Button, Card, EmptyState, InlineError, SegmentedControl, ShareButton, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import {
  fmtLine,
  historyKey,
  pickPayout,
  pickStatusOf,
  slipLegStatus,
  slipPayout,
  slipStatusOf,
  slipTotalOdds,
  type BetHistoryRow,
  type SlipHistoryRow,
  type SlipStatus,
} from "../../api/pickem";
import { getTeamShortName, TEAM_NAME_BY_ABBR } from "../../lib/nbaTeams";
import { useLanguage } from "../../context/useLanguage";
import { TR_TZ } from "../../lib/dates";

type PickFilter = "all" | "pending" | "settled";

const INITIAL_VISIBLE = 9;
const COLLAPSED_SLIP_LEGS = 5;

const DOT: Record<SlipStatus, string> = {
  open: "bg-text-tertiary",
  settling: "bg-accent-blue",
  won: "bg-status-success",
  lost: "bg-status-error",
  void: "bg-text-tertiary",
};

const TOP_BAR: Record<SlipStatus, string> = {
  open: "bg-border",
  settling: "bg-accent-blue",
  won: "bg-status-success",
  lost: "bg-status-error",
  void: "bg-border",
};

const STATUS_TEXT: Record<SlipStatus, string> = {
  open: "text-text-secondary",
  settling: "text-accent-blue",
  won: "text-status-success-text",
  lost: "text-status-error-text",
  void: "text-text-tertiary",
};

const fullTeamName = (abbr: string) => TEAM_NAME_BY_ABBR[abbr as keyof typeof TEAM_NAME_BY_ABBR] || abbr;
const shortTeam = (abbr: string) => getTeamShortName(abbr, abbr);

export interface MyPicksProps {
  signedIn: boolean;
  balance: number | null;
  loading: boolean;
  error: string | null;
  rows: BetHistoryRow[];
  slips: SlipHistoryRow[];
  loadedAt: number;
  onRetry: () => void;
  onSignIn: () => void;
  onOpenFixtures?: () => void;
}

type FeedEntry =
  | { kind: "single"; key: string; sortTime: string; status: SlipStatus; row: BetHistoryRow }
  | { kind: "slip"; key: string; sortTime: string; status: SlipStatus; slip: SlipHistoryRow };

/** The signed-in user's single picks and grouped multi-game slips. */
export function MyPicks({
  signedIn,
  balance,
  loading,
  error,
  rows,
  slips,
  loadedAt,
  onRetry,
  onSignIn,
  onOpenFixtures,
}: MyPicksProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [filter, setFilter] = useState<PickFilter>("all");
  const [expanded, setExpanded] = useState(false);

  const fmtInt = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const fmtOdds = (o: number) =>
    `${o.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
        timeZone: TR_TZ,
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    [tr],
  );

  const statusLabel: Record<SlipStatus, string> = tr
    ? { open: "Bekliyor", settling: "Sonuç bekleniyor", won: "Kazandı", lost: "Kaybetti", void: "İade" }
    : { open: "Waiting", settling: "Awaiting result", won: "Won", lost: "Lost", void: "Void" };

  const entries: FeedEntry[] = useMemo(() => {
    const singles: FeedEntry[] = rows.map((row) => ({
      kind: "single",
      key: historyKey(row),
      sortTime: row.created_at || row.start_utc,
      status: pickStatusOf(row, loadedAt),
      row,
    }));
    const grouped: FeedEntry[] = slips.map((slip) => ({
      kind: "slip",
      key: `slip:${slip.id}`,
      sortTime: slip.created_at,
      status: slipStatusOf(slip, loadedAt),
      slip,
    }));
    return [...singles, ...grouped].sort((a, b) => b.sortTime.localeCompare(a.sortTime));
  }, [rows, slips, loadedAt]);

  const pendingCount = entries.filter((e) => e.status === "open" || e.status === "settling").length;
  const settledCount = entries.length - pendingCount;
  const showFilter = pendingCount > 0 && settledCount > 0;
  const effectiveFilter: PickFilter = showFilter ? filter : "all";

  const filtered = useMemo(() => {
    if (effectiveFilter === "pending") return entries.filter((e) => e.status === "open" || e.status === "settling");
    if (effectiveFilter === "settled") return entries.filter((e) => e.status === "won" || e.status === "lost" || e.status === "void");
    return entries;
  }, [entries, effectiveFilter]);

  const visible = expanded ? filtered : filtered.slice(0, INITIAL_VISIBLE);
  const hasMore = filtered.length > INITIAL_VISIBLE;

  if (!signedIn) {
    return (
      <EmptyState
        icon={<ListChecks size={20} strokeWidth={1.5} />}
        title={tr ? "Tahminlerini görmek için giriş yap" : "Sign in to view your picks"}
        description={
          tr
            ? "Maçlara sanal coin ile tekli veya kupon tahmini yap, kazandığın ve bekleyen tahminlerini buradan takip et."
            : "Place virtual coin single picks or slips on games and track your active and settled predictions here."
        }
        actionLabel={tr ? "Giriş yap" : "Sign in"}
        onAction={onSignIn}
      />
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Card key={i} padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border-light px-3.5 py-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-14" />
            </div>
            <div className="flex items-center justify-between px-3.5 py-3">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-4 w-8" />
              <Skeleton className="h-6 w-24" />
            </div>
            <div className="flex items-center justify-between border-t border-border-light px-3.5 py-2">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <InlineError
        title={tr ? "Tahminler yüklenemedi" : "Picks failed to load"}
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={<ListChecks size={20} strokeWidth={1.5} />}
        title={tr ? "Henüz tahmin yok" : "No picks yet"}
        description={
          tr
            ? "Açık maçlardan Kazanan veya Handikap seçerek tekli ya da çoklu kupon oluştur."
            : "Select Winner or Handicap odds on open games to place a single pick or multi-game slip."
        }
        actionLabel={onOpenFixtures ? (tr ? "Fikstüre git" : "Open Fixtures") : undefined}
        onAction={onOpenFixtures}
      />
    );
  }

  return (
    <div className="space-y-4">
      {(showFilter || balance != null) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {showFilter ? (
            <SegmentedControl
              ariaLabel={tr ? "Tahmin filtresi" : "Pick filter"}
              value={effectiveFilter}
              onChange={(next) => {
                setFilter(next);
                setExpanded(false);
              }}
              items={[
                { id: "all", label: tr ? "Tümü" : "All", count: entries.length },
                { id: "pending", label: tr ? "Bekleyen" : "Pending", count: pendingCount },
                { id: "settled", label: tr ? "Sonuçlanan" : "Settled", count: settledCount },
              ]}
            />
          ) : (
            <span />
          )}

          {balance != null && (
            <p className="text-sm tabular-nums text-text-secondary">
              {tr ? "Bakiye" : "Balance"}:{" "}
              <span className="font-semibold text-text-primary">{fmtInt(balance)} coin</span>
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((entry) => {
          if (entry.kind === "slip") {
            return (
              <SlipHistoryCard
                key={entry.key}
                slip={entry.slip}
                status={entry.status}
                loadedAt={loadedAt}
                tr={tr}
                fmtInt={fmtInt}
                fmtOdds={fmtOdds}
                dateFmt={dateFmt}
                statusLabel={statusLabel}
              />
            );
          }

          const { row: r, status: st } = entry;
          const payout = pickPayout(r.stake, r.odds);
          const scored = r.home_score != null && r.away_score != null;
          const awayWon = r.winner === r.away;
          const homeWon = r.winner === r.home;
          const pickedAway = r.pick === r.away;
          const pickedHome = r.pick === r.home;

          return (
            <Card key={entry.key} padding="none" className="overflow-hidden">
              <div className={`h-0.5 w-full ${TOP_BAR[st]}`} aria-hidden="true" />

              <div className="flex items-center justify-between gap-2 border-b border-border-light px-3.5 py-2 text-xs">
                <span className="tabular-nums text-text-tertiary">{dateFmt.format(new Date(r.start_utc))}</span>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 font-medium ${STATUS_TEXT[st]}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${DOT[st]}`} aria-hidden="true" />
                    {statusLabel[st]}
                  </span>
                  <ShareButton
                    compact
                    className="!h-6 !px-1.5"
                    getPayload={() => ({
                      kind: "pickem",
                      dateLabel: dateFmt.format(new Date(r.start_utc)),
                      awayTeam: r.away,
                      homeTeam: r.home,
                      awayName: fullTeamName(r.away),
                      homeName: fullTeamName(r.home),
                      market: r.market === "spread" ? "spread" : "winner",
                      pickedTeamAbbr: r.pick,
                      pickedTeamName: fullTeamName(r.pick),
                      line: r.line ?? null,
                      odds: r.odds,
                      stake: r.stake,
                      payout: st === "won" ? payout : null,
                      status: st === "won" ? "won" : st === "lost" ? "lost" : "pending",
                      finalScore: scored ? `${r.away_score} - ${r.home_score}` : null,
                    })}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <TeamLogo abbr={r.away} name={fullTeamName(r.away)} size={24} className="shrink-0" />
                  <span
                    title={fullTeamName(r.away)}
                    className={`truncate text-sm ${
                      pickedAway
                        ? "font-semibold text-accent-blue"
                        : awayWon
                          ? "font-semibold text-text-primary"
                          : "font-medium text-text-secondary"
                    }`}
                  >
                    {shortTeam(r.away)}
                  </span>
                  {pickedAway && <Check size={13} strokeWidth={2} className="shrink-0 text-accent-blue" aria-hidden="true" />}
                </div>

                <div className="shrink-0 px-1 text-center tabular-nums">
                  {scored ? (
                    <span className="text-sm">
                      <span className={awayWon ? "font-semibold text-text-primary" : "text-text-tertiary"}>
                        {r.away_score}
                      </span>
                      <span className="mx-1 text-text-tertiary">-</span>
                      <span className={homeWon ? "font-semibold text-text-primary" : "text-text-tertiary"}>
                        {r.home_score}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-text-tertiary">vs</span>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                  {pickedHome && <Check size={13} strokeWidth={2} className="shrink-0 text-accent-blue" aria-hidden="true" />}
                  <span
                    title={fullTeamName(r.home)}
                    className={`truncate text-right text-sm ${
                      pickedHome
                        ? "font-semibold text-accent-blue"
                        : homeWon
                          ? "font-semibold text-text-primary"
                          : "font-medium text-text-secondary"
                    }`}
                  >
                    {shortTeam(r.home)}
                  </span>
                  <TeamLogo abbr={r.home} name={fullTeamName(r.home)} size={24} className="shrink-0" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border-light px-3.5 py-2 text-xs tabular-nums">
                <span className="text-text-secondary">
                  {r.market === "spread" && r.line != null && (
                    <>
                      <span>
                        {tr ? "Handikap" : "Handicap"} {r.pick} {fmtLine(r.line)}
                      </span>
                      <span className="mx-1.5 text-text-tertiary">·</span>
                    </>
                  )}
                  <span className="font-medium text-text-primary">{fmtInt(r.stake)} coin</span>
                  <span className="mx-1.5 text-text-tertiary">·</span>
                  <span>{fmtOdds(r.odds)}</span>
                </span>

                {st === "won" ? (
                  <span className="font-semibold text-status-success-text">+{fmtInt(payout - r.stake)} coin</span>
                ) : st === "lost" ? (
                  <span className="font-semibold text-status-error-text">-{fmtInt(r.stake)} coin</span>
                ) : (
                  <span className="text-text-tertiary">
                    {tr ? "Olası" : "Pays"}{" "}
                    <span className="font-semibold text-text-primary">{fmtInt(payout)} coin</span>
                  </span>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <Button variant="secondary" size="sm" onClick={() => setExpanded((e) => !e)}>
            {expanded ? (
              <>
                <ChevronUp size={14} strokeWidth={1.5} aria-hidden="true" />
                {tr ? "Daha az göster" : "Show less"}
              </>
            ) : (
              <>
                <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
                {tr ? `Tümünü göster (${filtered.length})` : `Show all (${filtered.length})`}
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

/** One grouped multi-game slip card showing all legs together with combined odds and payout. */
function SlipHistoryCard({
  slip,
  status,
  loadedAt,
  tr,
  fmtInt,
  fmtOdds,
  dateFmt,
  statusLabel,
}: {
  slip: SlipHistoryRow;
  status: SlipStatus;
  loadedAt: number;
  tr: boolean;
  fmtInt: (n: number) => string;
  fmtOdds: (o: number) => string;
  dateFmt: Intl.DateTimeFormat;
  statusLabel: Record<SlipStatus, string>;
}) {
  const [showAllLegs, setShowAllLegs] = useState(false);
  const totalOdds = slipTotalOdds(slip.legs);
  const payout = slipPayout(slip.stake, totalOdds);
  const hasOverflow = slip.legs.length > COLLAPSED_SLIP_LEGS;
  const visibleLegs = showAllLegs || !hasOverflow ? slip.legs : slip.legs.slice(0, COLLAPSED_SLIP_LEGS);
  const hiddenCount = slip.legs.length - visibleLegs.length;

  return (
    <Card padding="none" className="overflow-hidden">
      <div className={`h-0.5 w-full ${TOP_BAR[status]}`} aria-hidden="true" />

      <div className="flex items-center justify-between gap-2 border-b border-border-light px-3.5 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <Layers size={13} strokeWidth={1.5} className="shrink-0 text-accent-blue" aria-hidden="true" />
          <span className="font-medium text-text-primary">
            {tr ? `Kupon · ${slip.legs.length} maç` : `Slip · ${slip.legs.length} games`}
          </span>
          <span className="truncate tabular-nums text-text-tertiary">
            · {dateFmt.format(new Date(slip.created_at))}
          </span>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 font-medium ${STATUS_TEXT[status]}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${DOT[status]}`} aria-hidden="true" />
          {statusLabel[status]}
        </span>
      </div>

      <ul className="divide-y divide-border-light px-3.5" role="list">
        {visibleLegs.map((leg) => {
          const legSt = slipLegStatus(leg, loadedAt);
          const opp = leg.pick === leg.home ? leg.away : leg.home;
          const scored = leg.home_score != null && leg.away_score != null;
          const pickText =
            leg.market === "spread" && leg.line != null
              ? `${shortTeam(leg.pick)} ${fmtLine(leg.line)}`
              : shortTeam(leg.pick);
          const marketLabel =
            leg.market === "spread"
              ? tr
                ? "Handikap"
                : "Handicap"
              : tr
                ? "Kazanan"
                : "Winner";

          return (
            <li key={leg.game_id} className="flex items-center gap-2 py-2">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[legSt]}`} aria-hidden="true" />
              <TeamLogo abbr={leg.pick} name={fullTeamName(leg.pick)} size={18} className="shrink-0" />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium ${leg.voided ? "text-text-tertiary line-through" : "text-text-primary"}`}>
                  {pickText}
                </p>
                <p className="truncate text-xs tabular-nums text-text-tertiary">
                  {marketLabel} · {leg.pick === leg.home ? "vs" : "@"} {shortTeam(opp)}
                  {scored && ` · ${leg.away_score}-${leg.home_score}`}
                </p>
              </div>
              <span className={`shrink-0 text-xs font-medium tabular-nums ${leg.voided ? "text-text-tertiary" : "text-text-secondary"}`}>
                {leg.voided ? (tr ? "İptal" : "Void") : fmtOdds(leg.odds)}
              </span>
            </li>
          );
        })}
      </ul>

      {hasOverflow && (
        <div className="border-t border-border-light px-3.5 py-1.5">
          <button
            type="button"
            onClick={() => setShowAllLegs((v) => !v)}
            className="flex w-full items-center justify-center gap-1 rounded-sm py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          >
            {showAllLegs ? (
              <>
                <ChevronUp size={13} strokeWidth={1.5} aria-hidden="true" />
                {tr ? "Daha az göster" : "Show fewer legs"}
              </>
            ) : (
              <>
                <ChevronDown size={13} strokeWidth={1.5} aria-hidden="true" />
                {tr ? `+${hiddenCount} maç daha göster` : `Show +${hiddenCount} more legs`}
              </>
            )}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-border-light px-3.5 py-2 text-xs tabular-nums">
        <span className="text-text-secondary">
          <span className="font-medium text-text-primary">{fmtInt(slip.stake)} coin</span>
          <span className="mx-1.5 text-text-tertiary">·</span>
          <span className="font-semibold text-accent-blue">{fmtOdds(totalOdds)}</span>
        </span>

        {status === "won" ? (
          <span className="font-semibold text-status-success-text">+{fmtInt(payout - slip.stake)} coin</span>
        ) : status === "lost" ? (
          <span className="font-semibold text-status-error-text">-{fmtInt(slip.stake)} coin</span>
        ) : status === "void" ? (
          <span className="font-medium text-text-secondary">{tr ? "İade edildi" : "Refunded"}</span>
        ) : (
          <span className="text-text-tertiary">
            {tr ? "Olası" : "Pays"}{" "}
            <span className="font-semibold text-text-primary">{fmtInt(payout)} coin</span>
          </span>
        )}
      </div>
    </Card>
  );
}
