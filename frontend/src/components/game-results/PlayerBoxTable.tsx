import { useState, useMemo } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import type { PlayerBoxScore } from "./types";
import { boxLabel, fmtInt, fmtPct, parseMinutes } from "./utils";
import { updateUrlRoute } from "../../lib/router";
import { useLanguage } from "../../context/useLanguage";
import { boxFantasyPoints } from "../../lib/fantasyPoints";

type SortKey = "Player" | "MIN" | "PTS" | "REB" | "AST" | "STL" | "BLK" | "TOV" | "PF" | "+/-" | "FG" | "3P" | "FT" | "FP";

const STAT_COLUMNS: { key: SortKey; label: string; hideOnMobile?: boolean }[] = [
  { key: "MIN", label: "MIN", hideOnMobile: true },
  { key: "PTS", label: "PTS" },
  { key: "REB", label: "REB" },
  { key: "AST", label: "AST" },
  { key: "STL", label: "STL", hideOnMobile: true },
  { key: "BLK", label: "BLK", hideOnMobile: true },
  { key: "TOV", label: "TOV", hideOnMobile: true },
  { key: "PF", label: "PF", hideOnMobile: true },
  { key: "+/-", label: "+/-" },
  { key: "FG", label: "FG" },
  { key: "3P", label: "3P", hideOnMobile: true },
  { key: "FT", label: "FT", hideOnMobile: true },
  { key: "FP", label: "FP" },
];

const mobileHide = (hide?: boolean) => (hide ? "hidden sm:table-cell" : "");

const sortValue = (p: PlayerBoxScore, key: SortKey): number | string => {
  switch (key) {
    case "Player":
      return p.PLAYER_NAME ?? "";
    case "MIN":
      return parseMinutes(p.MIN);
    case "+/-":
      return p.PLUS_MINUS ?? -999;
    case "FG":
      return p.FGM ?? 0;
    case "3P":
      return p.FG3M ?? 0;
    case "FT":
      return p.FTM ?? 0;
    case "FP":
      return boxFantasyPoints(p) ?? -999;
    default:
      return Number(p[key as keyof PlayerBoxScore]) || 0;
  }
};

const shotCell = (made?: number | null, att?: number | null, pct?: number | null) =>
  made == null && att == null ? (
    "-"
  ) : (
    <>
      <span className="text-text-primary">{fmtInt(made ?? null)}</span>
      <span className="text-text-muted">/{fmtInt(att ?? null)}</span>
      <span className="ml-1.5 hidden text-text-muted lg:inline">{fmtPct(pct ?? null)}</span>
    </>
  );

export function PlayerBoxTable({
  players,
  onSelectPlayer,
}: {
  players: PlayerBoxScore[];
  accent?: string;
  onSelectPlayer?: (player: PlayerBoxScore) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [sortCol, setSortCol] = useState<SortKey>("MIN");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const handleSort = (col: SortKey) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "Player" ? "asc" : "desc");
    }
  };

  const sortRows = (rows: PlayerBoxScore[]) =>
    [...rows].sort((a, b) => {
      const va = sortValue(a, sortCol);
      const vb = sortValue(b, sortCol);
      const diff = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      if (diff !== 0) return sortDir === "asc" ? diff : -diff;
      const minDiff = parseMinutes(b.MIN) - parseMinutes(a.MIN);
      if (minDiff !== 0) return minDiff;
      return (b.PTS ?? 0) - (a.PTS ?? 0);
    });

  // Live games split by who is on the floor now instead of who started.
  const live = players.some((p) => p.ON_COURT === 1);
  const { starters, bench, inactive } = useMemo(() => {
    if (live) {
      const onCourt = players.filter((p) => p.ON_COURT === 1);
      const sat = players.filter((p) => p.ON_COURT !== 1);
      return {
        starters: sortRows(onCourt),
        bench: sortRows(sat.filter((p) => parseMinutes(p.MIN) > 0)),
        inactive: sat.filter((p) => parseMinutes(p.MIN) <= 0),
      };
    }
    const played = players.filter((p) => parseMinutes(p.MIN) > 0);
    return {
      starters: sortRows(played.filter((p) => p.IS_STARTER === 1)),
      bench: sortRows(played.filter((p) => p.IS_STARTER !== 1)),
      inactive: players.filter((p) => parseMinutes(p.MIN) <= 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, sortCol, sortDir, live]);

  const hasStarterInfo = live || players.some((p) => p.IS_STARTER === 1);
  const played = players.filter((p) => parseMinutes(p.MIN) > 0 || p.ON_COURT === 1);
  const sum = (k: keyof PlayerBoxScore) => played.reduce((a, p) => a + (Number(p[k]) || 0), 0);
  const maxOf = (k: keyof PlayerBoxScore) => Math.max(0, ...played.map((p) => Number(p[k]) || 0));
  const maxReb = maxOf("REB");
  const maxAst = maxOf("AST");
  const maxStl = maxOf("STL");
  const maxBlk = maxOf("BLK");
  const maxFp = Math.max(0, ...played.map((p) => boxFantasyPoints(p) ?? 0));
  const totalFp = played.reduce((a, p) => a + (boxFantasyPoints(p) ?? 0), 0);

  const lead = (v: number | null | undefined, max: number) =>
    v != null && v === max && max > 0 ? "font-semibold text-text-primary" : "text-text-secondary";

  const goToPlayer = (p: PlayerBoxScore) => {
    if (onSelectPlayer) {
      onSelectPlayer(p);
      return;
    }
    updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID });
  };

  const renderRow = (p: PlayerBoxScore) => {
    const pm = p.PLUS_MINUS ?? null;
    const pMin = parseMinutes(p.MIN);
    const fp = boxFantasyPoints(p);
    return (
      <tr key={p.PLAYER_ID} className="group">
        <td className="sticky left-0 z-sticky bg-background-page px-1.5 py-2 sm:px-2">
          <button
            type="button"
            onClick={() => goToPlayer(p)}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus"
            aria-label={`${p.PLAYER_NAME} ${tr ? "profilini aç" : "open profile"}`}
          >
            <PlayerPhoto playerId={p.PLAYER_ID} name={p.PLAYER_NAME} size={32} className="hidden shrink-0 sm:block" />
            <span className="text-sm font-semibold leading-tight text-text-primary group-hover:underline sm:truncate">
              {p.PLAYER_NAME}
            </span>
          </button>
        </td>
        <td className="hidden px-1.5 py-2 text-right text-xs tabular-nums text-text-muted sm:table-cell sm:px-2">{Math.round(pMin)}</td>
        <td className="px-1.5 py-2 sm:px-2">
          <div className="flex items-center justify-end gap-2">
            <span className="w-7 text-right text-base font-semibold tabular-nums text-text-primary">{fmtInt(p.PTS)}</span>
          </div>
        </td>
        <td className={`px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums ${lead(p.REB, maxReb)}`}>{fmtInt(p.REB)}</td>
        <td className={`px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums ${lead(p.AST, maxAst)}`}>{fmtInt(p.AST)}</td>
        <td className={`hidden px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums sm:table-cell ${lead(p.STL, maxStl)}`}>{fmtInt(p.STL)}</td>
        <td className={`hidden px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums sm:table-cell ${lead(p.BLK, maxBlk)}`}>{fmtInt(p.BLK)}</td>
        <td className="hidden px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums text-text-secondary sm:table-cell">{fmtInt(p.TOV)}</td>
        <td
          className={`hidden px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums sm:table-cell ${
            (p.PF ?? 0) >= 5
              ? "font-semibold text-status-error-text"
              : (p.PF ?? 0) === 4
                ? "font-medium text-status-warning-text"
                : "text-text-secondary"
          }`}
        >
          {fmtInt(p.PF ?? null)}
        </td>
        <td
          className={`px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums ${
            pm == null
              ? "text-text-muted"
              : pm > 0
                ? "font-medium text-status-success-text"
                : pm < 0
                  ? "font-medium text-status-error-text"
                  : "text-text-secondary"
          }`}
        >
          {pm == null ? "-" : pm > 0 ? `+${pm}` : pm}
        </td>
        <td className="whitespace-nowrap px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums">{shotCell(p.FGM, p.FGA, p.FG_PCT)}</td>
        <td className="hidden whitespace-nowrap px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums sm:table-cell">{shotCell(p.FG3M, p.FG3A, p.FG3_PCT)}</td>
        <td className="hidden whitespace-nowrap px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums sm:table-cell">
          {shotCell(p.FTM, p.FTA, p.FT_PCT)}
        </td>
        <td className={`px-1.5 py-2 sm:px-2 text-right text-xs tabular-nums ${lead(fp, maxFp)}`}>
          {fp == null ? "-" : fp}
        </td>
      </tr>
    );
  };

  const groupLabel = (label: string, count: number, onCourt = false) => (
    <tr>
      <td colSpan={STAT_COLUMNS.length + 1} className="px-1.5 pb-1.5 pt-4 text-xs font-medium text-text-secondary sm:px-2">
        {/* The cell spans the whole row, so the label itself sticks to stay in view when the table scrolls. */}
        <span className="sticky left-3 inline-flex items-center gap-1.5">
          {onCourt && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-status-success" />}
          {label} <span className="tabular-nums text-text-muted">{count}</span>
        </span>
      </td>
    </tr>
  );

  const total = (v: number | string) => (
    <td className="px-1.5 py-2.5 sm:px-2 text-right text-xs font-semibold tabular-nums text-text-primary">{v}</td>
  );

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={tr ? "Oyuncu istatistikleri" : "Player box score"}
      className="overflow-x-auto focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus"
    >
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border">
            <th
              scope="col"
              aria-sort={sortCol === "Player" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
              className="sticky left-0 z-sticky bg-background-page px-1.5 py-2.5 sm:px-2 text-left text-xs font-medium text-text-secondary sm:min-w-48 sm:px-3"
            >
              <button
                type="button"
                onClick={() => handleSort("Player")}
                className="inline-flex cursor-pointer items-center gap-1 hover:text-text-primary"
              >
                <span className={sortCol === "Player" ? "font-semibold text-text-primary" : ""}>
                  {tr ? "Oyuncu" : "Player"}
                </span>
                {sortCol === "Player" &&
                  (sortDir === "asc" ? <ChevronUp size={16} className="text-accent-blue" /> : <ChevronDown size={16} className="text-accent-blue" />)}
              </button>
            </th>
            {STAT_COLUMNS.map(({ key, label, hideOnMobile }) => {
              const isActive = sortCol === key;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={isActive ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                  className={`px-1.5 py-2.5 sm:px-2 text-right text-xs font-medium ${mobileHide(hideOnMobile)} ${
                    isActive ? "font-semibold text-text-primary" : "text-text-secondary"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(key)}
                    className="inline-flex cursor-pointer items-center justify-end gap-0.5 hover:text-text-primary"
                  >
                    <span>{boxLabel(label, tr)}</span>
                    {isActive &&
                      (sortDir === "asc" ? <ChevronUp size={16} className="text-accent-blue" /> : <ChevronDown size={16} className="text-accent-blue" />)}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-light">
          {players.length === 0 ? (
            <tr>
              <td colSpan={STAT_COLUMNS.length + 1} className="px-3 py-6 text-center text-xs text-text-muted">
                {tr ? "Bu takım için oyuncu kaydı bulunamadı." : "No player rows for this side."}
              </td>
            </tr>
          ) : hasStarterInfo ? (
            <>
              {starters.length > 0 &&
                (live
                  ? groupLabel(tr ? "Sahada" : "On the floor", starters.length, true)
                  : groupLabel(tr ? "İlk 5" : "Starters", starters.length))}
              {starters.map(renderRow)}
              {bench.length > 0 && groupLabel(live ? (tr ? "Kenarda" : "On the bench") : tr ? "Yedekler" : "Bench", bench.length)}
              {bench.map(renderRow)}
            </>
          ) : (
            [...starters, ...bench].map(renderRow)
          )}
        </tbody>
        {played.length > 0 && (
          <tfoot>
            <tr className="border-t border-border">
              <td className="sticky left-0 z-sticky bg-background-page px-3 py-2.5 text-xs font-semibold text-text-primary">
                {tr ? "Takım toplamı" : "Team totals"}
              </td>
              <td className="hidden sm:table-cell" />
              {total(sum("PTS"))}
              {total(sum("REB"))}
              {total(sum("AST"))}
              <td className="hidden px-1.5 py-2.5 sm:px-2 text-right text-xs font-semibold tabular-nums text-text-primary sm:table-cell">{sum("STL")}</td>
              <td className="hidden px-1.5 py-2.5 sm:px-2 text-right text-xs font-semibold tabular-nums text-text-primary sm:table-cell">{sum("BLK")}</td>
              <td className="hidden px-1.5 py-2.5 sm:px-2 text-right text-xs font-semibold tabular-nums text-text-primary sm:table-cell">{sum("TOV")}</td>
              <td className="hidden px-1.5 py-2.5 sm:px-2 text-right text-xs font-semibold tabular-nums text-text-primary sm:table-cell">{sum("PF")}</td>
              <td />
              <td className="whitespace-nowrap px-1.5 py-2.5 sm:px-2 text-right text-xs font-medium tabular-nums text-text-secondary">{sum("FGM")}/{sum("FGA")}</td>
              <td className="hidden whitespace-nowrap px-1.5 py-2.5 sm:px-2 text-right text-xs font-medium tabular-nums text-text-secondary sm:table-cell">{sum("FG3M")}/{sum("FG3A")}</td>
              <td className="hidden whitespace-nowrap px-1.5 py-2.5 sm:px-2 text-right text-xs font-medium tabular-nums text-text-secondary sm:table-cell">
                {sum("FTM")}/{sum("FTA")}
              </td>
              {total(totalFp)}
            </tr>
            {inactive.length > 0 && (
              <tr className="border-t border-border-light">
                <td colSpan={STAT_COLUMNS.length + 1} className="px-3 py-2 text-xs text-text-muted">
                  {tr ? "Oynamadı: " : "Did not play: "}
                  {inactive.map((p) => p.PLAYER_NAME).join(", ")}
                </td>
              </tr>
            )}
          </tfoot>
        )}
      </table>
    </div>
  );
}
