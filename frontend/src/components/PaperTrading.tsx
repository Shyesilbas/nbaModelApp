import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, ClipboardCheck, HelpCircle, Lock } from "lucide-react";
import { Button, Card, DatePicker, EmptyState, InlineError, Skeleton, PageHeader, SegmentedControl, Tabs } from "./common";
import TeamLogo from "./TeamLogo";
import { TEAM_NAME_BY_ABBR, getTeamShortName } from "../lib/nbaTeams";
import { CalibrationChart, RollingAccuracyChart } from "./paper/PaperCharts";
import { BaselineComparison, VersionTable, type Evaluation } from "./paper/PaperBaselines";
import BacktestCalibration from "./paper/BacktestCalibration";
import MarginOutcomes from "./paper/MarginOutcomes";
import { handicapOf } from "./paper/handicap";
import PublishSnapshotButton from "./PublishSnapshotButton";
import { STATIC_DATA } from "../lib/staticData";
import { loadPrivateApiFresh } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { fill } from "../lib/fill";
import { ModelChangelogContent } from "./prediction/ModelChangelogModal";
import { useLanguage } from "../context/useLanguage";

type PaperGame = {
  game_id: string;
  game_date: string;
  home_team: string;
  away_team: string;
  model_version: string;
  home_win_probability: number;
  predicted_winner: string;
  /** Finished games only: the side the plain Elo rating favoured before tip-off. */
  elo_winner?: string | null;
  predicted_home_score: number;
  predicted_away_score: number;
  valid: boolean;
  origin?: "live" | "backfill";
  created_utc?: string;
  start_utc?: string;
  status: "final" | "pending";
  actual_home_score?: number;
  actual_away_score?: number;
  actual_winner?: string;
  correct?: boolean;
  predicted_margin?: number;
  actual_margin?: number;
  predicted_total?: number;
  actual_total?: number;
  injury_report?: {
    published_et: string;
    submitted: Record<string, boolean>;
    players: { team: string; player_name: string; status: string; reason: string }[];
  };
};

type Band = { label: string; games: number; accuracy: number; mean_confidence: number };

type Summary = {
  games_logged: number;
  games_pending: number;
  games_graded: number;
  backfilled_graded: number;
  invalid_late: number;
  accuracy: number | null;
  brier: number | null;
  log_loss: number | null;
  home_baseline_accuracy: number | null;
  elo_accuracy?: number | null;
  mae_margin: number | null;
  mae_total: number | null;
  bands: Band[];
};

type Report = { season: string; summary: Summary; evaluation?: Evaluation; games: PaperGame[] };

type SectionTab = "games" | "versions" | "calibration" | "highlights";
type ReportTab = SectionTab | "releases";
type GameStatusFilter = "all" | "correct" | "wrong" | "pending";

/** Shown only where the plain Elo call differs from the model's: the games where the model adds anything. */
function EloNote({ game }: { game: PaperGame }) {
  if (!game.elo_winner || game.elo_winner === game.predicted_winner) return null;
  return <span className="text-xs text-text-muted">Elo: {game.elo_winner}</span>;
}

const teamName = (abbr: string) => TEAM_NAME_BY_ABBR[abbr as keyof typeof TEAM_NAME_BY_ABBR] || abbr;
const shortTeam = (abbr: string) => getTeamShortName(abbr, teamName(abbr));
const pct = (v: number | null, digits = 1) => (v == null ? "-" : `${(v * 100).toFixed(digits)}%`);
const signed = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));

const injuryTitle = (g: PaperGame) =>
  g.injury_report?.players.map((p) => `${p.team} ${p.player_name}: ${p.status} (${p.reason})`).join("\n") ?? "";

function KpiCard({
  label,
  value,
  hint,
  tooltip,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  tooltip?: string;
  tone?: "default" | "positive" | "negative";
}) {
  const valueColor =
    tone === "positive"
      ? "text-status-success-text"
      : tone === "negative"
        ? "text-status-error-text"
        : "text-text-primary";

  return (
    <Card padding="sm" className="flex flex-col justify-between" title={tooltip}>
      <dt className="text-xs font-medium text-text-secondary">{label}</dt>
      <dd className={`mt-1 text-xl font-semibold tabular-nums sm:text-2xl ${valueColor}`}>{value}</dd>
      <p className="mt-1 text-xs tabular-nums text-text-muted sm:truncate">{hint}</p>
    </Card>
  );
}

function HandicapLine({ game, tr }: { game: PaperGame; tr: boolean }) {
  const h = handicapOf(game);
  if (!h) return null;
  const label = `${h.dog} +${h.line.toFixed(1)}`;
  if (h.held == null || game.status !== "final") {
    return <span className="text-xs text-text-muted">{label}</span>;
  }
  return (
    <span className="text-xs">
      <span className="text-text-muted">{label} </span>
      <span className={h.held ? "text-status-success-text" : "text-status-error-text"}>
        {h.held ? (tr ? "tuttu" : "held") : (tr ? "geçildi" : "beaten")}
      </span>
    </span>
  );
}

function MatchupCell({ game }: { game: PaperGame }) {
  const isFinal = game.status === "final";
  const awayWon = isFinal && game.actual_winner === game.away_team;
  const homeWon = isFinal && game.actual_winner === game.home_team;

  const row = (abbr: string, won: boolean) => (
    <div className="flex items-center gap-2">
      <TeamLogo abbr={abbr} name={teamName(abbr)} size={20} className="shrink-0" />
      <span
        title={teamName(abbr)}
        className={`text-sm ${!isFinal
          ? "font-medium text-text-primary"
          : won
            ? "font-semibold text-text-primary"
            : "font-normal text-text-secondary"
          }`}
      >
        {shortTeam(abbr)}
      </span>
    </div>
  );

  return (
    <div className="space-y-1.5">
      {row(game.away_team, awayWon)}
      {row(game.home_team, homeWon)}
    </div>
  );
}

interface Props {
  /** The release notes section is its own page (`?tab=model-changelog`); the others are local. */
  releases: boolean;
  onReleasesChange: (open: boolean) => void;
}

export default function PaperTrading({ releases, onReleasesChange }: Props) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const p = t.paper;
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [sectionTab, setSectionTab] = useState<SectionTab>("games");
  const [gameFilter, setGameFilter] = useState<GameStatusFilter>("all");
  const [showGuide, setShowGuide] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    loadPrivateApiFresh<Report>(`/frontend-data-api/paper-trading?season=${CURRENT_SEASON}`)
      .then((next) => {
        if (!active) return;
        setReport(next);
        setError(null);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }, []);

  const dates = useMemo(
    () => Array.from(new Set((report?.games ?? []).map((g) => g.game_date))).sort(),
    [report]
  );
  const activeDate = selectedDate && dates.includes(selectedDate) ? selectedDate : dates[dates.length - 1] ?? null;

  const dayGames = useMemo(
    () => (report?.games ?? []).filter((g) => g.game_date === activeDate).sort((a, b) => a.game_id.localeCompare(b.game_id)),
    [report, activeDate]
  );

  const filteredDayGames = useMemo(() => {
    if (gameFilter === "all") return dayGames;
    if (gameFilter === "pending") return dayGames.filter((g) => g.status === "pending");
    if (gameFilter === "correct") return dayGames.filter((g) => g.status === "final" && g.valid && g.correct === true);
    return dayGames.filter((g) => g.status === "final" && g.valid && g.correct === false);
  }, [dayGames, gameFilter]);

  const dateCounts = useMemo(() => {
    const map: Record<string, number> = {};
    (report?.games ?? []).forEach((g) => {
      map[g.game_date] = (map[g.game_date] ?? 0) + 1;
    });
    return map;
  }, [report]);

  const dayStats = useMemo(() => {
    const m: Record<string, { date: string; n: number; ok: number }> = {};
    (report?.games ?? []).forEach((g) => {
      if (g.status !== "final" || !g.valid || g.correct === undefined) return;
      const d = (m[g.game_date] ??= { date: g.game_date, n: 0, ok: 0 });
      d.n += 1;
      if (g.correct) d.ok += 1;
    });
    const all = Object.values(m);
    const pool = all.filter((d) => d.n >= 3);
    const list = pool.length >= 2 ? pool : all;
    const sorted = [...list].sort((a, b) => b.ok / b.n - a.ok / a.n || b.n - a.n || a.date.localeCompare(b.date));
    // Up to five days per side; the two lists never share a day.
    const k = Math.min(5, Math.floor(sorted.length / 2) || sorted.length);
    const best = sorted.slice(0, k);
    const worst = sorted.length > 1 ? sorted.slice(Math.max(k, sorted.length - k)).reverse() : [];
    return { best, worst };
  }, [report]);

  const latestVersion = useMemo(
    () =>
      (report?.games ?? [])
        .map((g) => g.model_version)
        .sort((a, b) => parseInt(a.replace(/\D/g, "") || "0", 10) - parseInt(b.replace(/\D/g, "") || "0", 10))
        .pop() ?? "",
    [report]
  );

  const dayGraded = dayGames.filter((g) => g.status === "final" && g.valid);
  const dayCorrect = dayGraded.filter((g) => g.correct).length;

  const injurySummary = (g: PaperGame) => {
    const r = g.injury_report;
    if (!r) return p.noInjuryReport;
    const out = r.players.filter((x) => x.status === "Out").length;
    const missing = Object.entries(r.submitted).filter(([, ok]) => !ok).map(([team]) => team);
    const time = r.published_et.split(" ").slice(1).join(" ");
    const base = fill(p.injurySummary, { time, out, uncertain: r.players.length - out });
    return missing.length ? `${base}, ${fill(p.injuryNotFiled, { teams: missing.join("/") })}` : base;
  };

  const sectionTabs = (
    <Tabs<ReportTab>
      ariaLabel={tr ? "Model karnesi bölümleri" : "Model report sections"}
      activeKey={releases ? "releases" : sectionTab}
      onChange={(id) => {
        if (id !== "releases") setSectionTab(id);
        if ((id === "releases") !== releases) onReleasesChange(id === "releases");
      }}
      items={[
        { id: "games", label: tr ? "Günlük tahminler" : "Daily predictions" },
        { id: "versions", label: tr ? "Sürüm karşılaştırması" : "Version comparison" },
        { id: "calibration", label: tr ? "Güven ve gidişat" : "Confidence & trend" },
        { id: "highlights", label: tr ? "Öne çıkanlar" : "Highlights" },
        { id: "releases", label: t.menu.modelChangelog },
      ]}
    />
  );

  // The release notes ship with the app, so they open even while the report loads or fails.
  if (releases) {
    return (
      <div className="space-y-4">
        <PageHeader title={p.title} />
        {sectionTabs}
        <p className="max-w-2xl text-sm text-text-secondary">
          {tr
            ? "Her güncellemede neyin değiştiği ve neyin aynı kaldığı. Metrikler 5 sezonluk walk-forward testinden (2021-22..2025-26), düşük olan daha iyi."
            : "What changed and what stayed the same in each update. Metrics come from the 5-season walk-forward test (2021-22..2025-26); lower is better."}
        </p>
        <Card padding="md">
          <ModelChangelogContent />
        </Card>
      </div>
    );
  }

  if (error) {
    return <InlineError title={t.common.loadFailed} message={error} onRetry={retryLoad} />;
  }

  if (loading || !report) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={92} />
          ))}
        </div>
        <Skeleton height={44} />
        <Skeleton height={320} />
      </div>
    );
  }

  const { summary: s, games } = report;

  if (games.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader title={p.title} actions={STATIC_DATA ? undefined : <PublishSnapshotButton />} />
        <EmptyState icon={<ClipboardCheck size={32} strokeWidth={1.5} />} title={p.emptyTitle} description={p.emptyBody} />
      </div>
    );
  }

  const edge = s.accuracy != null && s.home_baseline_accuracy != null ? s.accuracy - s.home_baseline_accuracy : null;
  // Last ten game days with graded picks: how the model is doing lately, next to the season figure.
  const gradedGames = games.filter((g) => g.status === "final" && g.valid && g.correct != null);
  const recentDays = new Set(Array.from(new Set(gradedGames.map((g) => g.game_date))).sort().slice(-10));
  const recent = gradedGames.filter((g) => recentDays.has(g.game_date));
  const recentOk = recent.filter((g) => g.correct).length;
  const recentAcc = recent.length ? recentOk / recent.length : null;
  const recentElo = recent.filter((g) => g.elo_winner);
  const recentEloAcc = recentElo.length ? recentElo.filter((g) => g.elo_winner === g.actual_winner).length / recentElo.length : null;
  const eloLine = (v: number | null | undefined) => (v == null ? "" : ` · Elo ${pct(v)}`);

  const resultBadges = (g: PaperGame) => {
    if (!g.valid) {
      return (
        <span className="inline-flex rounded-sm bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
          {p.resultLate}
        </span>
      );
    }
    if (g.status === "pending") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
          <span className="h-1.5 w-1.5 rounded-full bg-text-muted" aria-hidden="true" />
          {p.resultPending}
        </span>
      );
    }
    return (
      <div className="flex flex-col items-start gap-1">
        <span
          className={`inline-flex rounded-sm px-2 py-0.5 text-xs font-semibold ${g.correct ? "bg-status-success-bg text-status-success-text" : "bg-status-error-bg text-status-error-text"
            }`}
        >
          {g.correct ? p.resultCorrect : p.resultWrong}
        </span>
        {g.origin === "backfill" && (
          <span className="text-xs text-text-muted">{p.resultBackfill}</span>
        )}
      </div>
    );
  };

  const goToDay = (date: string) => {
    setSelectedDate(date);
    setGameFilter("all");
    setSectionTab("games");
  };

  const showGames = sectionTab === "games";
  const showVersions = sectionTab === "versions";
  const showCalibration = sectionTab === "calibration";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader title={p.title} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showGuide}
            leftIcon={<HelpCircle size={15} strokeWidth={1.5} />}
            onClick={() => setShowGuide((prev) => !prev)}
          >
            {p.howTitle}
          </Button>
          {!STATIC_DATA && <PublishSnapshotButton />}
        </div>
      </div>

      {/* On-demand Methodology Panel */}
      {showGuide && (
        <Card padding="md">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <h3 className="text-xs font-semibold text-text-primary">{p.howFrozenTitle}</h3>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{p.howFrozen}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-text-primary">{p.howGradedTitle}</h3>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{p.howGraded}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-text-primary">{p.howLabelsTitle}</h3>
              <ul className="mt-1 space-y-1 text-xs leading-relaxed text-text-secondary">
                <li><span className="font-semibold text-status-warning-text">{p.resultLate}:</span> {p.howLate}</li>
                <li><span className="font-semibold text-text-primary">{p.resultBackfill}:</span> {p.howBackfill}</li>
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* Season KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label={p.accuracy}
          value={pct(s.accuracy)}
          tone={s.accuracy == null ? "default" : s.accuracy >= 0.5 ? "positive" : "negative"}
          hint={
            s.games_graded
              ? tr
                ? `${Math.round((s.accuracy ?? 0) * s.games_graded)} / ${s.games_graded} doğru${eloLine(s.elo_accuracy)}`
                : `${Math.round((s.accuracy ?? 0) * s.games_graded)} / ${s.games_graded} correct${eloLine(s.elo_accuracy)}`
              : p.accuracyNone
          }
        />
        <KpiCard
          label={tr ? "Son 10 gün" : "Last 10 days"}
          value={pct(recentAcc)}
          tone={recentAcc == null ? "default" : recentAcc >= 0.5 ? "positive" : "negative"}
          hint={tr ? `${recentOk} / ${recent.length} doğru${eloLine(recentEloAcc)}` : `${recentOk} / ${recent.length} correct${eloLine(recentEloAcc)}`}
        />
        <KpiCard
          label={tr ? "Ev sahibi seçmeye göre" : "Vs picking home"}
          value={edge == null ? "-" : `${edge >= 0 ? "+" : ""}${(edge * 100).toFixed(1)}`}
          hint={
            s.home_baseline_accuracy != null
              ? tr
                ? `puan; hep ev sahibi ${pct(s.home_baseline_accuracy)}`
                : `pts; always home ${pct(s.home_baseline_accuracy)}`
              : p.edgeHint
          }
          tone={edge == null ? "default" : edge > 0 ? "positive" : edge < 0 ? "negative" : "default"}
        />
        <KpiCard
          label={tr ? "Skor farkı tahmini" : "Margin estimate"}
          value={s.mae_margin == null ? "-" : `±${s.mae_margin.toFixed(1)}`}
          hint={tr ? "sayı sapma, maç başına" : "points off per game"}
        />
      </dl>

      {sectionTabs}

      {/* 1. Daily Predictions & Results Section */}
      {showGames && (
        <section className="space-y-3" aria-label={tr ? "Günlük tahminler" : "Daily predictions"}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <DatePicker
                dates={dates}
                value={activeDate ?? ""}
                onChange={setSelectedDate}
                counts={dateCounts}
                formatDate={formatDate}
              />
              {dayGraded.length > 0 && (
                <span
                  className={`rounded-sm border px-2.5 py-1 text-xs font-medium tabular-nums ${
                    dayCorrect / dayGraded.length >= 0.5
                      ? "border-status-success-border bg-status-success-bg text-status-success-text"
                      : "border-status-error-border bg-status-error-bg text-status-error-text"
                  }`}
                >
                  {dayCorrect}/{dayGraded.length} {tr ? "doğru" : "correct"} · {pct(dayCorrect / dayGraded.length, 0)}
                </span>
              )}
            </div>

            <SegmentedControl
              ariaLabel={tr ? "Sonuç filtresi" : "Result filter"}
              value={gameFilter}
              onChange={setGameFilter}
              items={[
                { id: "all", label: tr ? "Tümü" : "All", count: dayGames.length },
                { id: "correct", label: p.resultCorrect, count: dayCorrect },
                { id: "wrong", label: p.resultWrong, count: dayGraded.length - dayCorrect },
                { id: "pending", label: p.resultPending, count: dayGames.filter((g) => g.status === "pending").length },
              ]}
            />
          </div>

          <Card padding="none" className="overflow-hidden">
            {/* Phone layout: one card per game, no sideways scrolling. */}
            <ul className="divide-y divide-border-light sm:hidden">
              {filteredDayGames.length === 0 ? (
                <li className="px-4 py-8 text-center text-xs text-text-secondary">
                  {tr ? "Seçili filtreyle eşleşen maç bulunamadı." : "No games match the selected filter."}
                </li>
              ) : (
                filteredDayGames.map((g) => {
                  const conf = Math.max(g.home_win_probability, 1 - g.home_win_probability);
                  return (
                    <li key={g.game_id} className="space-y-2 px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <MatchupCell game={g} />
                          {g.model_version !== latestVersion && (
                            <span className="text-xs font-medium tabular-nums text-text-muted">{g.model_version}</span>
                          )}
                        </div>
                        <div className="shrink-0">{resultBadges(g)}</div>
                      </div>
                      <div className="flex items-center gap-2 text-sm tabular-nums">
                        <span className="w-14 shrink-0 text-xs text-text-muted">{p.colPrediction}</span>
                        <TeamLogo abbr={g.predicted_winner} name={teamName(g.predicted_winner)} size={18} />
                        <span className="font-semibold text-text-primary">{shortTeam(g.predicted_winner)}</span>
                        <span className="rounded-sm bg-accent-blue-50 px-1.5 py-0.5 text-xs font-semibold text-accent-blue-800">
                          {pct(conf, 0)}
                        </span>
                        <span className="text-xs text-text-muted">
                          {g.predicted_away_score.toFixed(0)}–{g.predicted_home_score.toFixed(0)}
                        </span>
                        <EloNote game={g} />
                      </div>
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="w-14 shrink-0 text-xs text-text-muted">{tr ? "Handikap" : "Handicap"}</span>
                        <HandicapLine game={g} tr={tr} />
                      </div>
                      <div className="flex items-center gap-2 text-sm tabular-nums">
                        <span className="w-14 shrink-0 text-xs text-text-muted">{p.colFinal}</span>
                        {g.status === "final" ? (
                          <>
                            <span className="font-semibold text-text-primary">
                              {g.away_team} {g.actual_away_score} – {g.home_team} {g.actual_home_score}
                            </span>
                            {g.predicted_margin != null && g.actual_margin != null && (
                              <span className="text-xs text-text-muted">
                                {tr ? "Sapma" : "Error"} {signed(g.predicted_margin - g.actual_margin)}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-text-muted">{p.resultPending}</span>
                        )}
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-background-secondary text-xs font-semibold text-text-secondary">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">{p.colGame}</th>
                    <th scope="col" className="px-4 py-2.5">{p.colPrediction}</th>
                    <th scope="col" className="px-4 py-2.5">{p.colFinal}</th>
                    <th scope="col" className="px-4 py-2.5">{p.colResult}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-light">
                  {filteredDayGames.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-xs text-text-secondary">
                        {tr ? "Seçili filtreyle eşleşen maç bulunamadı." : "No games match the selected filter."}
                      </td>
                    </tr>
                  ) : (
                    filteredDayGames.map((g) => {
                      const conf = Math.max(g.home_win_probability, 1 - g.home_win_probability);
                      return (
                        <tr key={g.game_id} className="transition-colors hover:bg-background-tertiary">
                          <td className="whitespace-nowrap px-4 py-3 pr-6">
                            <div className="flex items-center gap-3">
                              <MatchupCell game={g} />
                              {g.model_version !== latestVersion && (
                                <span className="text-xs font-medium tabular-nums text-text-muted">
                                  {g.model_version}
                                </span>
                              )}
                            </div>
                            {g.created_utc && (
                              <div className="mt-1 flex items-center gap-1.5 text-xs tabular-nums text-text-muted">
                                {g.origin !== "backfill" && g.valid && g.start_utc && g.created_utc < g.start_utc ? (
                                  <span
                                    className="inline-flex items-center text-status-success-text"
                                    title={tr ? "Maç öncesi donduruldu" : "Snapshot before tip-off"}
                                    aria-label={tr ? "Maç öncesi donduruldu" : "Snapshot before tip-off"}
                                  >
                                    <Lock size={12} strokeWidth={2} aria-hidden="true" />
                                  </span>
                                ) : (
                                  <span>{tr ? "Kayıt" : "Snapshot"}</span>
                                )}
                                <span>
                                  {new Date(g.created_utc).toLocaleString(tr ? "tr-TR" : "en-US", {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums" title={`${injurySummary(g)}\n${injuryTitle(g)}`.trim()}>
                            <div className="flex items-center gap-2">
                              <TeamLogo abbr={g.predicted_winner} name={teamName(g.predicted_winner)} size={18} />
                              <span className="font-semibold text-text-primary">{shortTeam(g.predicted_winner)}</span>
                              <span className="rounded-sm bg-accent-blue-50 px-1.5 py-0.5 text-xs font-semibold text-accent-blue-800">
                                {pct(conf, 0)}
                              </span>
                              <EloNote game={g} />
                            </div>
                            <p className="mt-1 text-xs text-text-muted">
                              {g.away_team} {g.predicted_away_score.toFixed(0)} – {g.home_team} {g.predicted_home_score.toFixed(0)}
                            </p>
                            <p className="mt-0.5 tabular-nums">
                              <span className="text-xs text-text-muted">{tr ? "Handikap " : "Handicap "}</span>
                              <HandicapLine game={g} tr={tr} />
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                            {g.status === "final" ? (
                              <>
                                <p className="text-sm font-semibold text-text-primary">
                                  {g.away_team} {g.actual_away_score} – {g.home_team} {g.actual_home_score}
                                </p>
                                {g.predicted_margin != null && g.actual_margin != null && (
                                  <p className="mt-1 text-xs text-text-muted">
                                    {tr ? "Sapma" : "Error"} {signed(g.predicted_margin - g.actual_margin)}
                                  </p>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-text-muted">{p.resultPending}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">{resultBadges(g)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}

      {/* 2. Versions & Baselines Section */}
      {showVersions && report.evaluation && (
        <div className="space-y-4">
          <BaselineComparison evaluation={report.evaluation} />
          <VersionTable evaluation={report.evaluation} />
        </div>
      )}

      {/* 3. Calibration & Rolling Trends Section */}
      {sectionTab === "highlights" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {([
            { key: "best", title: tr ? "En iyi günler" : "Best days", days: dayStats.best },
            { key: "worst", title: tr ? "En kötü günler" : "Worst days", days: dayStats.worst },
          ] as const).map(({ key, title, days }) => (
            <Card key={key} padding="none">
              <h2 className="px-4 pb-2 pt-4 text-sm font-semibold text-text-primary">{title}</h2>
              {days.length > 0 ? (
                <ol className="divide-y divide-border-light">
                  {days.map((d, idx) => (
                    <li key={d.date}>
                      <button
                        type="button"
                        onClick={() => goToDay(d.date)}
                        title={tr ? "Günlük tahminlere git" : "Go to daily predictions"}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-background-tertiary"
                      >
                        <span className="w-4 text-xs tabular-nums text-text-tertiary">{idx + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium tabular-nums text-text-primary">{formatDate(d.date)}</span>
                          <span className="block text-xs tabular-nums text-text-tertiary">
                            {d.ok}/{d.n} {tr ? "doğru tahmin" : "correct"}
                          </span>
                        </span>
                        <span
                          className={`text-base font-semibold tabular-nums ${
                            key === "best" ? "text-status-success-text" : "text-status-error-text"
                          }`}
                        >
                          {((d.ok / d.n) * 100).toFixed(1)}%
                        </span>
                        <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-text-tertiary" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="px-4 pb-4 text-sm text-text-tertiary">{tr ? "Henüz veri yok" : "No data yet"}</p>
              )}
            </Card>
          ))}
        </div>
      )}

      {showCalibration && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <RollingAccuracyChart games={games} />
            <CalibrationChart bands={s.bands} />
          </div>

          <BacktestCalibration live={{ season: report.season, games: s.games_graded, accuracy: s.accuracy, bands: s.bands }} />
          <MarginOutcomes games={games} />
        </div>
      )}
    </div>
  );
}
