import { useMemo, useRef, useState, useEffect } from "react";
import { ArrowUpRight, ChevronDown, Search, UserRound, X } from "lucide-react";
import { TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../../lib/nbaTeams";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import { foldText } from "../../lib/names";
import type { PlayerProfile, SeasonAverages } from "../player/types";
import { getPlayerTeamAbbr, type AveragesMap } from "./metrics";

/** One side of the head-to-head matchup header: photo, name, team, and an inline player picker. */
export function PlayerCompareCard({
  slot,
  side,
  player,
  avgs,
  season,
  seasonAverages,
  profiles,
  excludeId,
  onPick,
  onOpenProfile,
}: {
  slot: string;
  /** "left" aligns toward the left edge; "right" mirrors for player 2 on desktop. */
  side: "left" | "right";
  player: PlayerProfile | undefined;
  avgs: SeasonAverages | null;
  season: string;
  seasonAverages: AveragesMap;
  profiles: PlayerProfile[];
  excludeId: number | undefined;
  onPick: (id: number) => void;
  onOpenProfile?: (id: number) => void;
}) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const results = useMemo(() => {
    const q = foldText(query);
    const filtered = profiles.filter((p) => {
      if (p.PLAYER_ID === excludeId) return false;
      if (!q) return true;
      const name = foldText(p.PLAYER_NAME);
      const abbr = (p.CURRENT_TEAM || p.CURRENT_TEAM_ABBREVIATION || "").toLowerCase();
      const teamFull = abbr && isKnownTeamAbbr(abbr) ? foldText(TEAM_NAME_BY_ABBR[abbr]) : "";
      return name.includes(q) || abbr.includes(q) || teamFull.includes(q);
    });

    filtered.sort((a, b) => {
      const aAvg = seasonAverages[String(a.PLAYER_ID)]?.[season];
      const bAvg = seasonAverages[String(b.PLAYER_ID)]?.[season];
      const aActive = aAvg != null ? 0 : 1;
      const bActive = bAvg != null ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      if (q) {
        const aPrefix = foldText(a.PLAYER_NAME).startsWith(q) ? 0 : 1;
        const bPrefix = foldText(b.PLAYER_NAME).startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      } else {
        // Default list: show top scorers first so picking a star is instant.
        const ptsDiff = (bAvg?.PTS ?? 0) - (aAvg?.PTS ?? 0);
        if (ptsDiff !== 0) return ptsDiff;
      }
      return a.PLAYER_NAME.localeCompare(b.PLAYER_NAME);
    });

    return filtered.slice(0, 25);
  }, [profiles, query, excludeId, seasonAverages, season]);

  const selectPlayer = (id: number) => {
    onPick(id);
    setOpen(false);
    setQuery("");
  };

  const teamAbbr = getPlayerTeamAbbr(player, avgs, season);
  const teamShort = teamAbbr && isKnownTeamAbbr(teamAbbr) ? getTeamShortName(teamAbbr, TEAM_NAME_BY_ABBR[teamAbbr]) : teamAbbr;
  const pos = player?.OFFICIAL_POSITION || player?.POSITION_GROUP;
  const isRight = side === "right";

  return (
    <div ref={ref} aria-label={slot} className="relative min-w-0">
      <div
        className={`flex flex-col items-center gap-2.5 text-center sm:flex-row sm:items-center sm:gap-4 ${
          isRight ? "sm:flex-row-reverse sm:text-right" : "sm:text-left"
        }`}
      >
        {player ? (
          <PlayerPhoto playerId={player.PLAYER_ID} name={player.PLAYER_NAME} size={64} className="shrink-0" />
        ) : (
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-border bg-background-tertiary text-text-secondary">
            <UserRound size={26} strokeWidth={1.5} aria-hidden="true" />
          </span>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className={`flex flex-wrap items-center justify-center gap-1.5 ${isRight ? "sm:justify-end" : "sm:justify-start"}`}>
            {player && onOpenProfile ? (
              <button
                type="button"
                onClick={() => onOpenProfile(player.PLAYER_ID)}
                title={tr ? "Oyuncu profiline git" : "Open player profile"}
                className="group inline-flex max-w-full cursor-pointer items-center gap-1 text-base font-bold leading-tight text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:text-lg"
              >
                <span className="truncate group-hover:underline">{player.PLAYER_NAME}</span>
                <ArrowUpRight
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="hidden shrink-0 text-text-muted transition-colors group-hover:text-text-primary sm:inline-block"
                />
              </button>
            ) : (
              <h2 className="truncate text-base font-bold leading-tight text-text-primary sm:text-lg">
                {player?.PLAYER_NAME ?? t.compare.selectPlayer}
              </h2>
            )}
          </div>

          <div
            className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs text-text-secondary ${
              isRight ? "sm:justify-end" : "sm:justify-start"
            }`}
          >
            {teamAbbr && (
              <span className="inline-flex items-center gap-1 font-medium text-text-primary">
                <TeamLogo abbr={teamAbbr} name={teamShort || teamAbbr} size={16} />
                <span>{teamShort}</span>
              </span>
            )}
            {pos && (
              <>
                <span className="text-text-muted" aria-hidden="true">·</span>
                <span>{pos}</span>
              </>
            )}
            {player && !avgs && (
              <>
                <span className="text-text-muted" aria-hidden="true">·</span>
                <span className="text-text-muted">{tr ? `${season} verisi yok` : `No ${season} data`}</span>
              </>
            )}
          </div>

          <div className={`pt-0.5 ${isRight ? "sm:flex sm:justify-end" : ""}`}>
            <button
              type="button"
              aria-expanded={open}
              aria-label={tr ? `${slot}: oyuncuyu değiştir` : `${slot}: change player`}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-border bg-background-page px-2.5 text-xs font-medium text-text-secondary transition-colors hover:border-card-border-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <span>{player ? (tr ? "Oyuncu değiştir" : "Change player") : t.compare.selectPlayer}</span>
              <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div
          className={`absolute top-full z-dropdown mt-2 w-72 rounded-md border border-border bg-background-primary p-2.5 shadow-md sm:w-80 ${
            isRight ? "right-0" : "left-0"
          }`}
        >
          <div className="relative">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
            />
            <input
              type="text"
              autoFocus
              autoComplete="off"
              aria-label={tr ? `${slot} için oyuncu ara` : `Search player for ${slot}`}
              placeholder={tr ? "Oyuncu adı veya takım ara..." : "Search player name or team..."}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results.length > 0) {
                  e.preventDefault();
                  selectPlayer(results[0].PLAYER_ID);
                }
              }}
              className="h-9 w-full rounded border border-border bg-background-page pl-8 pr-8 text-xs text-text-primary outline-none focus:border-border-focus"
            />
            {query && (
              <button
                type="button"
                aria-label={tr ? "Aramayı temizle" : "Clear search"}
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1 text-text-secondary hover:text-text-primary"
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
          <ul className="mt-2 max-h-64 divide-y divide-border-light overflow-y-auto">
            {results.length === 0 ? (
              <li className="p-3 text-center text-xs text-text-secondary">
                {tr ? `"${query}" ile eşleşen oyuncu bulunamadı.` : `No players found matching "${query}".`}
              </li>
            ) : (
              results.map((p) => {
                const pAvg = seasonAverages[String(p.PLAYER_ID)]?.[season];
                const pTeam = getPlayerTeamAbbr(p, pAvg, season);
                const pPos = p.OFFICIAL_POSITION || p.POSITION_GROUP;
                const subMeta = [pPos, pAvg?.PTS != null ? `${pAvg.PTS.toFixed(1)} PTS` : null]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={p.PLAYER_ID}>
                    <button
                      type="button"
                      onClick={() => selectPlayer(p.PLAYER_ID)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-left text-sm text-text-primary transition-colors hover:bg-background-tertiary focus-visible:bg-background-tertiary focus-visible:outline-none"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PlayerPhoto playerId={p.PLAYER_ID} name={p.PLAYER_NAME} size={28} className="shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-text-primary">{p.PLAYER_NAME}</p>
                          {subMeta && <p className="text-xs tabular-nums text-text-secondary">{subMeta}</p>}
                        </div>
                      </div>
                      {pTeam && (
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-text-secondary">
                          <TeamLogo abbr={pTeam} name={pTeam} size={16} />
                          <span>{pTeam}</span>
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
