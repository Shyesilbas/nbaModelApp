import React, { useEffect, useMemo, useState } from "react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { InlineError, Skeleton, Tabs } from "../common";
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

  return (
    <aside
      className="rounded border border-border-light bg-background-primary shadow-sm"
      aria-label={tr ? "Sezon liderleri" : "Season leaders"}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-light px-4 py-3">
        <h3 className="text-sm font-semibold text-text-primary">
          {tr ? "Sezon liderleri" : "Season leaders"}
        </h3>
        <span className="text-xs tabular-nums text-text-muted">{season}</span>
      </div>

      <Tabs
        ariaLabel={tr ? "Lider kategorisi" : "Leader category"}
        activeKey={stat}
        onChange={setStat}
        className="px-4"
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
        <div className="space-y-2 p-4" aria-busy="true">
          {Array.from({ length: TOP_N }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded" />
          ))}
        </div>
      ) : leaders.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-text-secondary">
          {tr ? "Bu sezon için yeterli veri yok." : "Not enough data for this season."}
        </p>
      ) : (
        <ol className="divide-y divide-border-light">
          {leaders.map((p, i) => (
            <li key={p.PLAYER_ID}>
              <button
                type="button"
                onClick={() => onSelectPlayer?.(p.PLAYER_ID)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-background-tertiary"
              >
                <span className="w-3 text-xs tabular-nums text-text-secondary">{i + 1}</span>
                <PlayerPhoto playerId={p.PLAYER_ID} name={p.PLAYER_NAME ?? ""} size={28} className="shrink-0" />
                <span className="min-w-0 flex-1 text-sm font-medium leading-tight text-text-primary line-clamp-2">
                  {p.PLAYER_NAME}
                </span>
                {p.TEAM && <TeamLogo abbr={p.TEAM} name={p.TEAM} size={18} className="shrink-0" />}
                <span className="w-10 text-right text-sm font-semibold tabular-nums text-accent-blue">
                  {p.VALUE.toFixed(1)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
};
