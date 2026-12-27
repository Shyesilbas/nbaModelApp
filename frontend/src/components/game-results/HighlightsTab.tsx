import { useEffect, useMemo, useState } from "react";
import { Clock } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { loadArchivedPlayByPlay } from "../../lib/archiveData";
import { Button, EmptyState, InlineError, Skeleton } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { updateUrlRoute } from "../../lib/router";
import { getTeamShortName } from "../../lib/nbaTeams";
import { periodLabel } from "../live/playText";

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

function reasonLabel(reason: string, event: PbpEvent, tr: boolean): string {
  const d = event.moment_detail ?? {};
  switch (reason) {
    case "back_to_back_3":
      return tr ? "Üst üste üçlük" : "Back-to-back 3PT";
    case "player_3_run":
      return tr ? "Sıcak el: 3 üçlük" : "Hot hand: 3 threes";
    case "lead_change":
      return tr ? "Liderlik değişimi" : "Lead change";
    case "go_ahead":
      return tr ? "Öne geçiş" : "Go-ahead basket";
    case "game_tie":
      return tr ? "Beraberlik" : "Game tie";
    case "game_winner":
      return tr ? "Maçın basketi" : "Game winner";
    case "clutch":
      return "Clutch";
    case "team_run":
      return d.run_team && d.run_points
          ? `${d.run_team} ${d.run_points}-0 ${tr ? "seri" : "run"}`
          : (tr ? "Skor serisi" : "Scoring run");
    case "largest_lead":
      return d.lead_team && d.lead
          ? `${d.lead_team} +${d.lead} ${tr ? "fark" : "lead"}`
          : (tr ? "En büyük fark" : "Largest lead");
    case "triple_double":
      return "Triple-double";
    case "double_double":
      return "Double-double";
    case "40_pt_game":
      return tr ? "40+ sayı" : "40+ PTS";
    case "30_pt_game":
      return tr ? "30+ sayı" : "30+ PTS";
    case "20_pt_game":
      return tr ? "20+ sayı" : "20+ PTS";
    case "10_ast":
      return tr ? "10 asist" : "10 AST";
    case "15_reb":
      return tr ? "15 ribaund" : "15 REB";
    case "5_stl":
      return tr ? "5 top çalma" : "5 STL";
    case "5_blk":
      return tr ? "5 blok" : "5 BLK";
    default:
      return reason.replaceAll("_", " ");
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

/** The play in one line ("LeBron James, üçlük"), and what made it matter below. */
function momentText(e: PbpEvent, tr: boolean) {
  const play = formatPlay(e, tr);
  const reasons = sortReasons(reasonsOf(e)).map((r) => reasonLabel(r, e, tr));
  const action = e.player_name ? play.action.toLocaleLowerCase(tr ? "tr" : "en") : play.action;
  return {
    title: e.player_name ? `${e.player_name}, ${action}` : play.action,
    note: [...reasons, ...(e.badges ?? []).map((b) => translateBadge(b, tr)), ...play.details].join(", "),
  };
}

/** The game's turning points as plain rows; empty when the season's data has no summary. */
function GameStory({ data, moments, tr }: { data: PbpData; moments: PbpEvent[]; tr: boolean }) {
  const s = data.summary;
  const items: [string, string][] = [];
  const [lead] = Object.entries(s?.largest_lead ?? {}).sort((a, b) => b[1] - a[1]);
  if (s?.second_half_lead_changes != null) {
    items.push([tr ? "İkinci yarıda öne geçme" : "Second-half lead changes", String(s.second_half_lead_changes)]);
  }
  if (lead && lead[1] > 0) items.push([tr ? "En büyük fark" : "Largest lead", `${getTeamShortName(lead[0], lead[0])} ${lead[1]}`]);
  if (s?.comeback_points && s.comeback_team) {
    const team = getTeamShortName(s.comeback_team, s.comeback_team);
    items.push([tr ? "Geri dönüş" : "Comeback", tr ? `${team}, ${s.comeback_points} sayıdan` : `${team}, from ${s.comeback_points} down`]);
  }
  const last = moments.findLast((e) => reasonsOf(e).some((r) => r === "go_ahead" || r === "lead_change" || r === "game_winner"));
  if (last) items.push([tr ? "Son öne geçiş" : "Last lead change", `${periodLabel(last.period, tr)} ${last.clock}`]);
  if (items.length === 0) return null;
  return (
    <aside className="lg:w-80 lg:shrink-0">
      <h2 className="text-lg font-semibold text-text-primary">{tr ? "Maçın hikâyesi" : "How it went"}</h2>
      <dl className="divide-y divide-border-light">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-3 text-sm">
            <dt className="text-text-secondary">{label}</dt>
            <dd className="text-right font-semibold tabular-nums text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

export function HighlightsTab({
  gameId,
  season,
  initialData,
  onShowAll,
}: {
  gameId: string;
  season?: string;
  initialData?: PbpData | null;
  /** Opens the full play-by-play tab. */
  onShowAll: () => void;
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

  const moments = useMemo(() => {
    const events = data?.events ?? [];
    const highlights = events.filter((e) => (e.badges?.length ?? 0) > 0 || reasonsOf(e).length > 0);
    return highlights.length > 0 ? highlights : events.filter((e) => e.points_scored > 0);
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label={tr ? "Önemli anlar yükleniyor" : "Loading highlights"}>
        <Skeleton className="h-12 w-full rounded" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded" />
        ))}
      </div>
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

  // Latest quarter first, and inside it the latest play first.
  const periods = [...new Set(moments.map((e) => e.period))].sort((a, b) => b - a);
  const openPlayer = (playerId: number) => updateUrlRoute({ tab: "player-profile", playerId });

  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
      <div className="min-w-0 flex-1 space-y-7">
        {moments.length === 0 && (
          <p className="py-8 text-center text-sm text-text-secondary">
            {tr ? "Bu maç için öne çıkan an bulunamadı." : "No highlights found for this game."}
          </p>
        )}
        {periods.map((period) => {
          const score = data.quarter_scores?.find((q) => q.quarter === (period <= 4 ? `Q${period}` : `OT${period - 4}`));
          return (
            <section key={period}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg font-semibold text-text-primary">{periodLabel(period, tr)}</h2>
                {score && (
                  <span className="text-xs tabular-nums text-text-secondary">
                    {data.away_team} {score.away}-{score.home} {data.home_team}
                  </span>
                )}
              </div>
              <ol className="divide-y divide-border-light">
                {moments
                  .filter((e) => e.period === period)
                  .reverse()
                  .map((e, i) => {
                    const { title, note } = momentText(e, tr);
                    return (
                      <li key={`${e.clock}-${i}`} className="flex items-center gap-3 py-3" title={e.description}>
                        <span className="w-10 shrink-0 text-xs tabular-nums text-text-secondary sm:w-12">{e.clock}</span>
                        {e.player_id ? (
                          <button
                            type="button"
                            onClick={() => openPlayer(e.player_id!)}
                            className="shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                            aria-label={`${e.player_name ?? ""} ${tr ? "profilini aç" : "open profile"}`}
                          >
                            <PlayerPhoto playerId={e.player_id} name={e.player_name ?? ""} size={36} />
                          </button>
                        ) : e.team ? (
                          <TeamLogo abbr={e.team} size={36} className="shrink-0" />
                        ) : (
                          <span className="w-9 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-text-primary">{title}</span>
                          {note && <span className="block text-xs tabular-nums text-text-secondary">{note}</span>}
                        </span>
                        <span className="shrink-0 text-base font-semibold tabular-nums text-text-primary">
                          {e.score_away}-{e.score_home}
                        </span>
                      </li>
                    );
                  })}
              </ol>
            </section>
          );
        })}
        <Button variant="secondary" onClick={onShowAll}>
          {tr ? "Bütün hareketleri göster" : "Show every play"}
        </Button>
      </div>
      <GameStory data={data} moments={moments} tr={tr} />
    </div>
  );
}
