import { useEffect, useMemo, useState } from "react";
import {
  Award,
  ArrowRightLeft,
  Clock,
  Flame,
  Sparkles,
  Trophy,
  TrendingUp,
  Zap,
  type LucideIcon,
} from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { loadArchivedPlayByPlay } from "../../lib/archiveData";
import { Badge, Card, EmptyState, InlineError, Skeleton } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { updateUrlRoute } from "../../lib/router";

export interface PbpEvent {
  period: number;
  clock: string;
  action_type: string;
  sub_type: string;
  team: string | null;
  player_id?: number | null;
  player_name: string | null;
  description: string;
  score_home: number;
  score_away: number;
  points_scored: number;
  badges?: string[];
  moment_reasons?: string[];
  moment_detail?: {
    run_team?: string;
    run_points?: number;
    lead_team?: string;
    lead?: number;
  };
}

export interface PbpData {
  game_id: string;
  home_team: string;
  away_team: string;
  quarter_scores: {
    quarter: string;
    home: number;
    away: number;
    home_total: number;
    away_total: number;
  }[];
  events: PbpEvent[];
  summary?: {
    largest_lead?: Record<string, number>;
    comeback_points?: number;
    comeback_team?: string | null;
    second_half_lead_changes?: number;
  };
}

const RUN_REASONS = ["team_run", "largest_lead"];
const LEAD_REASONS = ["lead_change", "go_ahead", "game_tie", "game_winner"];
const THREE_REASONS = ["back_to_back_3", "player_3_run"];
const MILESTONE_REASONS = [
  "20_pt_game",
  "30_pt_game",
  "40_pt_game",
  "double_double",
  "triple_double",
  "10_ast",
  "15_reb",
  "5_stl",
  "5_blk",
];

const KEY_MOMENT_REASONS = new Set([
  "badge",
  "clutch",
  ...RUN_REASONS,
  ...LEAD_REASONS,
  ...THREE_REASONS,
  ...MILESTONE_REASONS,
]);

const STRONG_REASONS = new Set(["clutch", "game_winner", "team_run", "triple_double", "30_pt_game", "40_pt_game"]);

const BADGE_LABELS_TR: Record<string, string> = {
  "points this quarter": "sayı (çeyrek)",
  "straight team points": "üst üste takım sayısı",
  "assists created": "asist",
  "rebounds secured": "ribaund",
  blocks: "blok",
  steals: "top çalma",
};

const translateBadge = (badge: string, tr: boolean) => {
  if (!tr) return badge;
  const m = badge.match(/^(\d+) (.+)$/);
  const label = m ? BADGE_LABELS_TR[m[2]] : undefined;
  return m && label ? `${m[1]} ${label}` : badge;
};

const normalizePbpGameId = (gameId: string) => String(gameId).replace(/\D/g, "").padStart(10, "0");

const periodName = (period: number) => (period <= 4 ? `Q${period}` : `OT${period - 4}`);

interface ReasonMeta {
  label: string;
  icon: LucideIcon;
  className: string;
}

const NEUTRAL = "border-border bg-background-tertiary text-text-secondary";
const WARNING = "border-status-warning-border bg-status-warning-bg text-status-warning-text";
const SUCCESS = "border-status-success-border bg-status-success-bg text-status-success-text";
const ERROR = "border-status-error-border bg-status-error-bg text-status-error-text";
const INFO = "border-status-info-border bg-status-info-bg text-status-info-text";
const PRIMARY = "border-accent-blue bg-accent-blue-50 text-accent-blue-800";

function reasonMeta(reason: string, event: PbpEvent, tr: boolean): ReasonMeta {
  const d = event.moment_detail ?? {};
  switch (reason) {
    case "back_to_back_3":
      return { label: tr ? "Üst üste üçlük" : "Back-to-back 3PT", icon: Flame, className: WARNING };
    case "player_3_run":
      return { label: tr ? "Sıcak el: 3 üçlük" : "Hot hand: 3 threes", icon: Flame, className: WARNING };
    case "lead_change":
      return { label: tr ? "Liderlik değişimi" : "Lead change", icon: ArrowRightLeft, className: SUCCESS };
    case "go_ahead":
      return { label: tr ? "Öne geçiş" : "Go-ahead basket", icon: ArrowRightLeft, className: SUCCESS };
    case "game_tie":
      return { label: tr ? "Beraberlik" : "Game tie", icon: ArrowRightLeft, className: NEUTRAL };
    case "game_winner":
      return { label: tr ? "Maçın basketi" : "Game winner", icon: Trophy, className: ERROR };
    case "clutch":
      return { label: "Clutch", icon: Zap, className: ERROR };
    case "team_run":
      return {
        label: d.run_team && d.run_points
          ? `${d.run_team} ${d.run_points}-0 ${tr ? "seri" : "run"}`
          : (tr ? "Skor serisi" : "Scoring run"),
        icon: TrendingUp,
        className: PRIMARY,
      };
    case "largest_lead":
      return {
        label: d.lead_team && d.lead
          ? `${d.lead_team} +${d.lead} ${tr ? "fark" : "lead"}`
          : (tr ? "En büyük fark" : "Largest lead"),
        icon: TrendingUp,
        className: PRIMARY,
      };
    case "triple_double":
      return { label: "Triple-double", icon: Award, className: INFO };
    case "double_double":
      return { label: "Double-double", icon: Award, className: INFO };
    case "40_pt_game":
      return { label: tr ? "40+ sayı" : "40+ PTS", icon: Sparkles, className: INFO };
    case "30_pt_game":
      return { label: tr ? "30+ sayı" : "30+ PTS", icon: Sparkles, className: INFO };
    case "20_pt_game":
      return { label: tr ? "20+ sayı" : "20+ PTS", icon: Sparkles, className: NEUTRAL };
    case "10_ast":
      return { label: tr ? "10 asist" : "10 AST", icon: Award, className: NEUTRAL };
    case "15_reb":
      return { label: tr ? "15 ribaund" : "15 REB", icon: Award, className: NEUTRAL };
    case "5_stl":
      return { label: tr ? "5 top çalma" : "5 STL", icon: Award, className: NEUTRAL };
    case "5_blk":
      return { label: tr ? "5 blok" : "5 BLK", icon: Award, className: NEUTRAL };
    default:
      return { label: reason.replaceAll("_", " "), icon: Sparkles, className: NEUTRAL };
  }
}

const reasonsOf = (e: PbpEvent) => (e.moment_reasons ?? []).filter((r) => KEY_MOMENT_REASONS.has(r) && r !== "badge");

const REASON_PRIORITY = [
  "game_winner",
  "clutch",
  "triple_double",
  "40_pt_game",
  "team_run",
  "go_ahead",
  "lead_change",
  "game_tie",
  "30_pt_game",
  "player_3_run",
  "back_to_back_3",
  "largest_lead",
];

const sortReasons = (reasons: string[]) =>
  [...reasons].sort((a, b) => {
    const ia = REASON_PRIORITY.indexOf(a);
    const ib = REASON_PRIORITY.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

// The feed description repeats the player's surname ("Joe 25' 3PT Jump Shot");
// the name is already shown above it, so drop the duplicate prefix.
const cleanDescription = (e: PbpEvent) => {
  let text = (e.description || e.action_type || "").trim();
  let missed = false;
  if (/^MISS /.test(text)) {
    missed = true;
    text = text.slice(5);
  }
  const name = e.player_name?.trim();
  if (name && text.startsWith(`${name} `)) text = text.slice(name.length + 1);
  return { text, missed };
};

interface FormattedPlay {
  action: string;
  details: string[];
}

const SHOT_NOUNS: { re: RegExp; tr: string; en: string }[] = [
  { re: /\bDunk\b/i, tr: "Smaç", en: "Dunk" },
  { re: /\b(Layup|Finger Roll|Tip)\b/i, tr: "Turnike", en: "Layup" },
  { re: /\bHook\b/i, tr: "Kanca", en: "Hook shot" },
];

const TURNOVER_TR: Record<string, string> = {
  "lost ball": "top elden çıktı",
  "bad pass": "kötü pas",
  traveling: "adım",
  "out of bounds": "top dışarıda",
  "offensive foul": "hücum faulü",
  "shot clock": "24 saniye",
  "3 second violation": "3 saniye",
  "double dribble": "çift top",
  "kicked ball": "ayakla oynama",
  "step out of bounds": "çizgiye basma",
};

const ordinal = (n: number, tr: boolean) => (tr ? `${n}.` : `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`);

const shotStyle = (raw: string) =>
  raw
    .replace(/\b(Jump Shot|Jumper|Shot|Layup|Dunk|Hook)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function formatPlay(e: PbpEvent, tr: boolean): FormattedPlay {
  const { text, missed } = cleanDescription(e);
  let m: RegExpMatchArray | null;

  if ((m = text.match(/^REBOUND \(Off:(\d+) Def:(\d+)\)/i))) {
    const off = Number(m[1]);
    const def = Number(m[2]);
    return {
      action: tr ? "Ribaund" : "Rebound",
      details: [
        tr ? `Maçta ${off + def} ribaund` : `${off + def} REB on the night`,
        tr ? `${off} hücum, ${def} savunma` : `${off} off, ${def} def`,
      ],
    };
  }
  if ((m = text.match(/^STEAL \((\d+) STL\)/i))) {
    return { action: tr ? "Top çalma" : "Steal", details: [tr ? `Maçta ${m[1]} top çalma` : `${m[1]} STL on the night`] };
  }
  if ((m = text.match(/^BLOCK \((\d+) BLK\)/i))) {
    return { action: tr ? "Blok" : "Block", details: [tr ? `Maçta ${m[1]} blok` : `${m[1]} BLK on the night`] };
  }
  if ((m = text.match(/^(.*?)\s*Turnover \(P(\d+)\.T\d+\)/i))) {
    const kind = m[1].trim();
    const kindLabel = tr ? TURNOVER_TR[kind.toLowerCase()] ?? kind.toLowerCase() : kind.toLowerCase();
    return {
      action: tr ? "Top kaybı" : "Turnover",
      details: [kindLabel, tr ? `Oyuncunun ${m[2]}. top kaybı` : `${ordinal(Number(m[2]), false)} of the game`].filter(Boolean),
    };
  }
  if ((m = text.match(/Free Throw (?:(Technical|Flagrant [12]|Clear Path) )?(\d) of (\d)(?: \((\d+) PTS\))?/i))) {
    const details = [`${m[2]}/${m[3]}`];
    if (m[1]) details.push(tr ? (m[1].toLowerCase() === "technical" ? "teknik" : m[1].toLowerCase()) : m[1].toLowerCase());
    if (m[4]) details.push(tr ? `Toplam ${m[4]} sayı` : `${m[4]} PTS total`);
    return {
      action: missed ? (tr ? "Kaçan serbest atış" : "Missed free throw") : (tr ? "Serbest atış" : "Free throw"),
      details,
    };
  }
  if ((m = text.match(/^(?:(\d+)' )?(3PT )?(.+?)(?: \((\d+) PTS\))?(?: \((.+?) (\d+) AST\))?$/)) && /shot|layup|dunk|jumper|hook|fadeaway|tip/i.test(m[3])) {
    const [, dist, three, style, pts, astName, astN] = m;
    const noun = SHOT_NOUNS.find((n) => n.re.test(style));
    let action = three ? (tr ? "Üçlük" : "3-pointer") : noun ? (tr ? noun.tr : noun.en) : (tr ? "Şut" : "Jump shot");
    if (missed) action = tr ? `Kaçan ${action.toLocaleLowerCase("tr")}` : `Missed ${action.toLowerCase()}`;
    const details: string[] = [];
    if (dist && Number(dist) >= 3) {
      details.push(tr ? `${(Number(dist) * 0.3048).toFixed(1).replace(".", ",")} m` : `${dist} ft`);
    }
    const s = shotStyle(style);
    if (s) details.push(s);
    if (pts) details.push(tr ? `Toplam ${pts} sayı` : `${pts} PTS total`);
    if (astName) details.push(tr ? `Asist: ${astName} (${astN})` : `Assist: ${astName} (${astN})`);
    return { action, details };
  }
  if ((m = text.match(/^End of (\d+)(?:st|nd|rd|th) (Period|OT)/i))) {
    const n = Number(m[1]);
    const ot = m[2].toUpperCase() === "OT";
    return {
      action: tr ? `${n}. ${ot ? "uzatma" : "çeyrek"} sonu` : `End of ${ot ? `OT${n}` : `Q${n}`}`,
      details: [],
    };
  }
  if (/^Instant Replay/i.test(text)) {
    return { action: tr ? "Video inceleme" : "Instant replay", details: [] };
  }
  return { action: text.replace(/\s*\(\d{1,2}:\d{2} [AP]M [A-Z]{2,4}\)\s*$/, ""), details: [] };
}

function PlayText({ e, tr }: { e: PbpEvent; tr: boolean }) {
  const play = formatPlay(e, tr);
  return (
    <p className="mt-0.5 text-xs leading-snug text-text-muted" title={e.description}>
      <span className="font-medium text-text-secondary">{play.action}</span>
      {play.details.map((d) => (
        <span key={d} className="tabular-nums">
          <span aria-hidden="true"> · </span>
          {d}
        </span>
      ))}
    </p>
  );
}

const ACCENT_BORDER: Record<string, string> = {
  [ERROR]: "border-l-status-error",
  [WARNING]: "border-l-status-warning",
  [SUCCESS]: "border-l-status-success",
  [INFO]: "border-l-status-info",
  [PRIMARY]: "border-l-accent-blue",
  [NEUTRAL]: "border-l-border",
};

const ACCENT_TEXT: Record<string, string> = {
  [ERROR]: "text-status-error-text",
  [WARNING]: "text-status-warning-text",
  [SUCCESS]: "text-status-success-text",
  [INFO]: "text-status-info-text",
  [PRIMARY]: "text-accent-blue-800",
  [NEUTRAL]: "text-text-secondary",
};

function ScoreLine({ e, data, tr }: { e: PbpEvent; data: PbpData; tr: boolean }) {
  const away = data.away_team;
  const home = data.home_team;
  const scorer = e.points_scored > 0 ? e.team : null;
  const diff = e.score_home - e.score_away;
  const leader = diff > 0 ? home : diff < 0 ? away : null;
  const side = (abbr: string, score: number) => (
    <span className={`inline-flex items-baseline gap-1 ${scorer === abbr ? "text-text-primary" : "text-text-muted"}`}>
      <span className="text-xs font-medium">{abbr}</span>
      <span className={`text-sm tabular-nums ${scorer === abbr ? "font-semibold" : "font-medium"}`}>{score}</span>
    </span>
  );
  return (
    <div className="shrink-0 text-right">
      <p className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
        {side(away, e.score_away)}
        <span className="text-xs text-text-muted">–</span>
        {side(home, e.score_home)}
      </p>
      <p className="mt-0.5 text-xs tabular-nums text-text-muted">
        {e.points_scored > 0 && scorer && (
          <span className="font-semibold text-text-secondary">{scorer} +{e.points_scored}</span>
        )}
        {e.points_scored > 0 && scorer && <span aria-hidden="true"> · </span>}
        {leader ? `${leader} ${tr ? "önde" : "leads"} ${Math.abs(diff)}` : (tr ? "Berabere" : "Tied")}
      </p>
    </div>
  );
}

function SummaryStrip({ data, tr }: { data: PbpData; tr: boolean }) {
  const s = data.summary;
  if (!s) return null;
  const leads = Object.entries(s.largest_lead ?? {}).filter(([, v]) => v > 0);
  const items: { label: string; value: string }[] = [];
  if (leads.length > 0) {
    items.push({
      label: tr ? "En büyük fark" : "Largest lead",
      value: leads.map(([team, v]) => `${team} +${v}`).join(" · "),
    });
  }
  if (s.comeback_points && s.comeback_team) {
    items.push({
      label: tr ? "Geri dönüş" : "Biggest comeback",
      value: tr ? `${s.comeback_team}, ${s.comeback_points} sayı geriden` : `${s.comeback_team} from ${s.comeback_points} down`,
    });
  }
  if (s.second_half_lead_changes != null) {
    items.push({
      label: tr ? "2. yarı liderlik değişimi" : "2nd-half lead changes",
      value: String(s.second_half_lead_changes),
    });
  }
  if (items.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-xs text-text-secondary">{i.label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-text-primary">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HighlightsTab({
  gameId,
  season,
  initialData,
}: {
  gameId: string;
  season?: string;
  initialData?: PbpData | null;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${gameId}|${season ?? ""}|${reloadKey}`;
  const [result, setResult] = useState<{ key: string; data?: PbpData; error?: string } | null>(null);

  useEffect(() => {
    if (initialData) return;
    let cancelled = false;
    loadArchivedPlayByPlay(normalizePbpGameId(gameId), season)
      .then((data: PbpData) => {
        if (!cancelled) setResult({ key: requestKey, data });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            error: e instanceof Error && e.message ? e.message : (tr ? "Önemli anlar yüklenemedi." : "Failed to load highlights."),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, season, initialData, requestKey, tr]);

  const fetched = result?.key === requestKey ? result : null;
  const data = initialData ?? fetched?.data ?? null;
  const error = initialData ? undefined : fetched?.error;
  const loading = !initialData && !fetched;

  const baseEvents = useMemo(() => {
    const events = data?.events ?? [];
    const highlights = events.filter((e) => (e.badges?.length ?? 0) > 0 || reasonsOf(e).length > 0);
    return highlights.length > 0 ? highlights : events.filter((e) => e.points_scored > 0);
  }, [data]);

  const visible = baseEvents;

  if (loading) {
    return (
      <Card className="space-y-3" aria-busy="true" aria-label={tr ? "Önemli anlar yükleniyor" : "Loading highlights"}>
        <Skeleton className="h-12 w-full rounded" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded" />
        ))}
      </Card>
    );
  }

  if (error) {
    return (
      <InlineError
        title={tr ? "Önemli anlar yüklenemedi" : "Failed to load highlights"}
        message={error}
        onRetry={() => setReloadKey((k) => k + 1)}
      />
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<Clock size={24} strokeWidth={1.5} />}
        title={tr ? "Önemli anlar yok" : "No highlights available"}
        description={tr ? "Bu maç için play-by-play verisi henüz hazır değil." : "Play-by-play data is not yet recorded for this game."}
      />
    );
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-col gap-2 border-b border-border-light pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">
            {tr ? "Maçın dönüm noktaları" : "Key Matchup Moments & Turning Points"}
          </h3>
          <p className="mt-0.5 text-xs text-text-secondary">
            {tr
              ? "Skor serileri, ikinci yarıdaki liderlik değişimleri, clutch basketler ve eşik performansları"
              : "Scoring runs, second-half lead changes, clutch executions, and milestone performances"}
          </p>
        </div>
        <Badge variant="neutral">
          <span className="tabular-nums">{visible.length}</span> {tr ? "an" : "events"}
        </Badge>
      </div>

      <SummaryStrip data={data} tr={tr} />

      <ol className="max-h-screen overflow-y-auto">
        {visible.map((e, idx) => {
          const reasons = sortReasons(reasonsOf(e));
          const strong = reasons.some((r) => STRONG_REASONS.has(r));
          const headline = reasons.length > 0 ? reasonMeta(reasons[0], e, tr) : null;
          const HeadlineIcon = headline?.icon;
          const showPeriod = idx === 0 || visible[idx - 1].period !== e.period;
          const qs = showPeriod ? data.quarter_scores?.find((q) => q.quarter === `Q${e.period}`) : undefined;
          return (
            <li key={`hl-${e.period}-${e.clock}-${idx}`}>
              {showPeriod && (
                <div className="sticky top-0 z-sticky flex items-center justify-between gap-3 border-b border-border bg-background-primary px-3 py-2">
                  <span className="text-xs font-semibold text-text-primary">{periodName(e.period)}</span>
                  {qs && (
                    <span className="text-xs tabular-nums text-text-muted">
                      {tr ? "Periyot" : "Period"}{" "}
                      <span className="text-text-secondary">
                        {data.away_team} {qs.away} – {qs.home} {data.home_team}
                      </span>
                    </span>
                  )}
                </div>
              )}
              <div
                className={`flex flex-wrap items-start gap-x-2 gap-y-2 border-b border-l-2 border-b-border-light px-3 py-3 sm:flex-nowrap sm:gap-3 ${
                  strong && headline ? `${ACCENT_BORDER[headline.className]} bg-background-secondary` : "border-l-transparent"
                }`}
              >
                <div className="w-11 shrink-0 pt-1 sm:w-12">
                  <p className="text-sm font-semibold tabular-nums text-text-secondary">{e.clock}</p>
                </div>

                <div className="shrink-0 pt-0.5">
                  {e.player_id ? (
                    <button
                      type="button"
                      onClick={() => updateUrlRoute({ tab: "player-profile", playerId: e.player_id! })}
                      className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus"
                      aria-label={e.player_name ? `${e.player_name} ${tr ? "profilini aç" : "open profile"}` : undefined}
                    >
                      <PlayerPhoto playerId={e.player_id} name={e.player_name || (tr ? "Oyuncu" : "Player")} size={36} />
                    </button>
                  ) : e.team ? (
                    <TeamLogo abbr={e.team} name="" size={36} />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background-tertiary text-text-muted">
                      <Clock size={16} strokeWidth={1.5} aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  {headline && HeadlineIcon && (
                    <p className={`mb-0.5 inline-flex items-center gap-1 text-xs font-semibold ${ACCENT_TEXT[headline.className]}`}>
                      <HeadlineIcon size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                      {headline.label}
                    </p>
                  )}
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {e.player_name && (
                      e.player_id ? (
                        <button
                          type="button"
                          onClick={() => updateUrlRoute({ tab: "player-profile", playerId: e.player_id! })}
                          className="cursor-pointer text-sm font-semibold text-text-primary hover:underline"
                        >
                          {e.player_name}
                        </button>
                      ) : (
                        <span className="text-sm font-semibold text-text-primary">{e.player_name}</span>
                      )
                    )}
                    {e.team && <span className="text-xs text-text-muted">{e.team}</span>}
                  </div>
                  <PlayText e={e} tr={tr} />
                  {(reasons.length > 1 || (e.badges?.length ?? 0) > 0) && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {reasons.slice(1).map((r) => {
                        const meta = reasonMeta(r, e, tr);
                        const Icon = meta.icon;
                        return (
                          <span
                            key={r}
                            className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-medium ${meta.className}`}
                          >
                            <Icon size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                            {meta.label}
                          </span>
                        );
                      })}
                      {(e.badges ?? []).map((b) => (
                        <span
                          key={b}
                          className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-medium ${NEUTRAL}`}
                        >
                          <Award size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                          {translateBadge(b, tr)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="w-full sm:w-auto">
                  <ScoreLine e={e} data={data} tr={tr} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {visible.length === 0 && (
        <p className="py-8 text-center text-xs text-text-muted">
          {tr ? "Bu maç için öne çıkan an bulunamadı." : "No highlights found for this game."}
        </p>
      )}
    </Card>
  );
}
