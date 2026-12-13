import { useMemo, useState } from "react";
import { User, ChevronDown } from "lucide-react";
import { CURRENT_SEASON } from "../../lib/constants";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { fmtPct, fmtStat, qualifiesForLeaders } from "./format";
import type { PlayerProfile, SeasonAverages } from "./types";
import { Button, EmptyState, SegmentedControl } from "../common";
import { useLanguage } from "../../context/useLanguage";

/* ─────────── League leaders (landing) ─────────── */
type LeaderKey = "PTS" | "REB" | "AST" | "STL" | "BLK" | "FG_PCT" | "FG3_PCT";
const LEADER_COLS: { key: LeaderKey; label: string; pct?: boolean }[] = [
  { key: "PTS", label: "PTS" },
  { key: "REB", label: "REB" },
  { key: "AST", label: "AST" },
  { key: "STL", label: "STL" },
  { key: "BLK", label: "BLK" },
  { key: "FG_PCT", label: "FG%", pct: true },
  { key: "FG3_PCT", label: "3P%", pct: true },
];
const POSITION_GROUPS = [
  { id: "all", label: "Tümü" },
  { id: "GUARD", label: "Guard" },
  { id: "FORWARD", label: "Forward" },
  { id: "CENTER", label: "Center" },
];
const PAGE_SIZE = 25;

export function DiscoveryGrid({
  profiles,
  averagesData,
  onSelect,
  seasons,
}: {
  profiles: PlayerProfile[];
  averagesData: Record<string, Record<string, SeasonAverages>>;
  onSelect: (p: PlayerProfile) => void;
  seasons: string[];
}) {
  const { t, language } = useLanguage();
  const seasonsDesc = useMemo(() => [...seasons].reverse(), [seasons]);
  const defaultSeason = useMemo(
    () =>
      seasonsDesc.find((sn) =>
        profiles.some((p) => qualifiesForLeaders(averagesData[String(p.PLAYER_ID)]?.[sn]))
      ) ??
      seasonsDesc[0] ??
      "",
    [profiles, averagesData, seasonsDesc]
  );
  const [season, setSeason] = useState(defaultSeason);
  const [team, setTeam] = useState("all");
  const [position, setPosition] = useState("all");
  const [sortKey, setSortKey] = useState<LeaderKey>("PTS");
  const [shown, setShown] = useState(PAGE_SIZE);

  const rows = useMemo(
    () =>
      profiles.flatMap((p) => {
        const a = averagesData[String(p.PLAYER_ID)]?.[season];
        if (!qualifiesForLeaders(a)) return [];
        const rowTeam =
          season === CURRENT_SEASON && p.CURRENT_TEAM
            ? p.CURRENT_TEAM
            : a.teams?.[a.teams.length - 1] ?? p.CURRENT_TEAM ?? null;
        return [{ p, a, team: rowTeam }];
      }),
    [profiles, averagesData, season]
  );
  const teams = useMemo(
    () => [...new Set(rows.map((r) => r.team).filter(Boolean) as string[])].sort(),
    [rows]
  );
  const list = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            (team === "all" || r.team === team) &&
            (position === "all" || r.p.POSITION_GROUP === position)
        )
        .sort((x, y) => (y.a[sortKey] ?? -1) - (x.a[sortKey] ?? -1)),
    [rows, team, position, sortKey]
  );
  const reset = () => setShown(PAGE_SIZE);

  const selectCls =
    "h-9 rounded border border-border-light bg-background-primary shadow-sm px-3 text-sm font-medium text-text-primary focus:border-border-focus focus:ring-1 focus:ring-border-focus focus:outline-none transition-colors";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">
            {language === "tr" ? "Lig liderleri" : "League Leaders"}
          </h2>
          <p className="text-xs sm:text-sm text-text-secondary">
            {language === "tr"
              ? "Maç başına ortalamalar · en az %70 maç · "
              : "Per-game averages · min. 70% games · "}
            <span className="tabular-nums font-medium text-text-primary">{list.length}</span> {language === "tr" ? "oyuncu" : "players"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.common.season}
            value={season}
            onChange={(e) => {
              setSeason(e.target.value);
              setTeam("all");
              reset();
            }}
            className={`${selectCls} tabular-nums`}
          >
            {seasonsDesc.map((sn) => (
              <option key={sn} value={sn}>
                {sn}
              </option>
            ))}
          </select>
          <select
            aria-label={t.common.team}
            value={team}
            onChange={(e) => {
              setTeam(e.target.value);
              reset();
            }}
            className={selectCls}
          >
            <option value="all">{language === "tr" ? "Tüm takımlar" : "All teams"}</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <SegmentedControl
            ariaLabel={language === "tr" ? "Pozisyon" : "Position"}
            value={position}
            onChange={(id) => {
              setPosition(id);
              reset();
            }}
            items={POSITION_GROUPS.map((g) => ({
              id: g.id,
              label:
                g.id === "all"
                  ? (language === "tr" ? "Tümü" : "All")
                  : g.id === "FORWARD"
                    ? (language === "tr" ? "Forvet" : "Forward")
                    : g.id === "CENTER"
                      ? (language === "tr" ? "Pivot" : "Center")
                      : g.label,
            }))}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded border border-border-light bg-background-primary shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-background-tertiary text-left text-xs font-semibold text-text-secondary">
              <th className="w-8 px-2 py-2.5 sm:w-10 sm:px-3">#</th>
              <th className="px-3 py-2.5">{language === "tr" ? "Oyuncu" : "Player"}</th>
              <th className="hidden px-3 py-2.5 sm:table-cell">{language === "tr" ? "Takım" : "Team"}</th>
              <th className="hidden px-3 py-2.5 text-right sm:table-cell">{language === "tr" ? "Maç" : "GP"}</th>
              {LEADER_COLS.map((c, ci) => (
                <th key={c.key} className={`px-0.5 py-1 text-right sm:px-2 ${ci >= 3 ? "hidden sm:table-cell" : ""}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setSortKey(c.key);
                      reset();
                    }}
                    aria-sort={sortKey === c.key ? "descending" : "none"}
                    className={`inline-flex cursor-pointer items-center justify-end gap-0.5 rounded px-1 py-1 transition-colors hover:text-text-primary sm:px-1.5 ${sortKey === c.key ? "font-semibold text-text-primary" : ""
                      }`}
                  >
                    <span>{c.label}</span>
                    {sortKey === c.key && <ChevronDown size={14} strokeWidth={1.5} className="text-accent-blue" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {list.slice(0, shown).map(({ p, a, team: t }, i) => (
              <tr
                key={p.PLAYER_ID}
                onClick={() => onSelect(p)}
                className="cursor-pointer hover:bg-background-tertiary transition-colors"
              >
                <td className="px-2 py-2.5 tabular-nums text-text-secondary text-xs sm:px-3">{i + 1}</td>
                <td className="px-2 py-2.5 sm:px-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(p);
                    }}
                    className="flex items-center gap-2 text-left cursor-pointer sm:gap-3"
                  >
                    <PlayerPhoto
                      playerId={p.PLAYER_ID}
                      name={p.PLAYER_NAME ?? ""}
                      size={32}
                      className="rounded-full border border-border"
                    />
                    <div className="max-w-28 leading-tight sm:max-w-none sm:whitespace-nowrap">
                      <span className="font-medium text-text-primary">{p.PLAYER_NAME}</span>
                      {p.OFFICIAL_POSITION && (
                        <span className="ml-2 hidden text-xs text-text-secondary font-normal sm:inline">
                          {p.OFFICIAL_POSITION}
                        </span>
                      )}
                    </div>
                  </button>
                </td>
                <td className="hidden px-3 py-2.5 sm:table-cell">
                  {t && (
                    <span className="flex items-center gap-2 text-text-secondary text-xs font-medium">
                      <TeamLogo abbr={t} name={t} size={20} />
                      <span className="hidden sm:inline">{t}</span>
                    </span>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums text-text-secondary text-xs whitespace-nowrap sm:table-cell">
                  {a.games_played}/{a.games_total}
                </td>
                {LEADER_COLS.map((c, ci) => (
                  <td
                    key={c.key}
                    className={`px-2 py-2.5 text-right tabular-nums text-xs sm:px-3 ${ci >= 3 ? "hidden sm:table-cell" : ""} ${sortKey === c.key
                      ? "font-semibold text-text-primary"
                      : "text-text-secondary font-normal"
                      }`}
                  >
                    {c.pct ? fmtPct(a[c.key]) : fmtStat(a[c.key])}
                  </td>
                ))}
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={4 + LEADER_COLS.length} className="px-4 py-8">
                  <EmptyState
                    icon={<User size={28} strokeWidth={1.5} />}
                    title={language === "tr" ? "Oyuncu bulunamadı" : "No players found"}
                    description={
                      language === "tr"
                        ? "Seçilen filtre kriterlerine uygun oyuncu kaydı mevcut değil."
                        : "No players match the selected filters."
                    }
                    actionLabel={language === "tr" ? "Filtreleri sıfırla" : "Reset filters"}
                    onAction={() => {
                      setTeam("all");
                      setPosition("all");
                      reset();
                    }}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {shown < list.length && (
        <div className="flex justify-center pt-2">
          <Button variant="secondary" size="md" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            {language === "tr" ? "Daha fazla göster" : "Show more"}
          </Button>
        </div>
      )}
    </div>
  );
}
