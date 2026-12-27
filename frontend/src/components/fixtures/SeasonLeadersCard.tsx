import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import { InlineError, SegmentedControl, Skeleton } from "../common";
import { getTeamShortName } from "../../lib/nbaTeams";
import { updateUrlRoute } from "../../lib/router";
import { loadPrivateApi } from "../../lib/dataCache";
import { useLanguage } from "../../context/useLanguage";

type StatKey = "PTS" | "REB" | "AST";

const STATS: { key: StatKey; tr: string; en: string }[] = [
  { key: "PTS", tr: "Sayı", en: "Points" },
  { key: "REB", tr: "Ribaund", en: "Rebounds" },
  { key: "AST", tr: "Asist", en: "Assists" },
];

const TOP_N = 5;

/** One row of /frontend-data-api/season-leaders: top players per season and stat, ranked by the API. */
type Leader = { PLAYER_ID: number; PLAYER_NAME: string | null; TEAM: string | null; VALUE: number };
type LeadersDoc = Record<string, Partial<Record<StatKey, Leader[]>>>;

interface SeasonLeadersCardProps {
  season: string;
  onSelectPlayer?: (playerId: number) => void;
}

export const SeasonLeadersCard: React.FC<SeasonLeadersCardProps> = ({ season, onSelectPlayer }) => {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [stat, setStat] = useState<StatKey>("PTS");
  const [data, setData] = useState<LeadersDoc | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    loadPrivateApi<LeadersDoc>("/frontend-data-api/season-leaders")
      .then((doc) => {
        if (!active) return;
        setData(doc);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);

  const leaders = useMemo(() => (data?.[season]?.[stat] ?? []).slice(0, TOP_N), [data, season, stat]);

  const locale = tr ? "tr-TR" : "en-US";

  return (
    <section className="space-y-4" aria-label={tr ? "Sezon liderleri" : "Season leaders"}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Sezon liderleri" : "Season leaders"}</h2>
        <button
          type="button"
          onClick={() => updateUrlRoute({ tab: "stats" })}
          className="inline-flex cursor-pointer items-center gap-1 rounded text-sm font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
        >
          {tr ? "Tümü" : "All"}
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <SegmentedControl
        ariaLabel={tr ? "Lider kategorisi" : "Leader category"}
        value={stat}
        onChange={setStat}
        items={STATS.map((s) => ({ id: s.key, label: tr ? s.tr : s.en }))}
      />

      {failed && !data ? (
        <InlineError
          title={tr ? "Liderler yüklenemedi" : "Leaders failed to load"}
          message={tr ? "Bağlantıyı kontrol edip tekrar deneyin." : "Check the connection and try again."}
          onRetry={() => {
            setFailed(false);
            setRetry((n) => n + 1);
          }}
          bordered={false}
        />
      ) : !data ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: TOP_N }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded" />
          ))}
        </div>
      ) : leaders.length === 0 ? (
        <p className="py-2 text-sm text-text-secondary">
          {tr ? "Bu sezon için yeterli veri yok." : "Not enough data for this season."}
        </p>
      ) : (
        <ol className="divide-y divide-border-light">
          {leaders.map((p) => (
            <li key={p.PLAYER_ID}>
              <button
                type="button"
                onClick={() => onSelectPlayer?.(p.PLAYER_ID)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                <PlayerPhoto playerId={p.PLAYER_ID} name={p.PLAYER_NAME ?? ""} size={36} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-text-primary group-hover:underline">{p.PLAYER_NAME}</span>
                  {p.TEAM && <span className="block text-xs text-text-secondary">{getTeamShortName(p.TEAM, p.TEAM)}</span>}
                </span>
                <span className="shrink-0 text-base font-semibold tabular-nums text-text-primary">
                  {p.VALUE.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};
