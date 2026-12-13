import { useMemo, useRef, useState, useEffect } from "react";
import { ArrowUpRight, Search, UserRound, X } from "lucide-react";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { Button, Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { foldText } from "../../lib/names";
import type { PlayerProfile, SeasonAverages } from "../player/types";
import { getPlayerTeamAbbr, type AveragesMap } from "./metrics";

/* ─────────── Player Hero Card with Selector Dropdown ─────────── */

export function PlayerCompareCard({
  slot,
  player,
  avgs,
  season,
  seasonAverages,
  profiles,
  excludeId,
  onPick,
  onOpenProfile,
  isLeadingOverall,
}: {
  slot: string;
  player: PlayerProfile | undefined;
  avgs: SeasonAverages | null;
  season: string;
  seasonAverages: AveragesMap;
  profiles: PlayerProfile[];
  excludeId: number | undefined;
  onPick: (id: number) => void;
  onOpenProfile?: (id: number) => void;
  isLeadingOverall: boolean;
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
      const aActive = seasonAverages[String(a.PLAYER_ID)]?.[season] != null ? 0 : 1;
      const bActive = seasonAverages[String(b.PLAYER_ID)]?.[season] != null ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      if (q) {
        const aPrefix = foldText(a.PLAYER_NAME).startsWith(q) ? 0 : 1;
        const bPrefix = foldText(b.PLAYER_NAME).startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      }
      return a.PLAYER_NAME.localeCompare(b.PLAYER_NAME);
    });

    return filtered.slice(0, 20);
  }, [profiles, query, excludeId, seasonAverages, season]);

  const selectPlayer = (id: number) => {
    onPick(id);
    setOpen(false);
    setQuery("");
  };

  const teamAbbr = getPlayerTeamAbbr(player, avgs, season);
  const teamName = teamAbbr && isKnownTeamAbbr(teamAbbr) ? TEAM_NAME_BY_ABBR[teamAbbr] : teamAbbr;
  const seasonTeams =
    avgs?.teams && avgs.teams.length > 0
      ? teamAbbr && avgs.teams[avgs.teams.length - 1] !== teamAbbr
        ? [...avgs.teams, teamAbbr]
        : avgs.teams
      : [];
  const multiTeamLabel = seasonTeams.length > 1 ? seasonTeams.join(" / ") : null;

  return (
    <Card
      padding="sm"
      className={`h-full transition-colors lg:relative ${isLeadingOverall ? "border-accent-blue ring-1 ring-accent-blue" : ""}`}
      ref={ref}
      aria-label={slot}
    >
      <div className="flex h-full flex-col items-center justify-between gap-2 text-center md:flex-row md:gap-3 md:text-left">
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 md:flex-row md:items-center md:gap-3">
          {player ? (
            <PlayerPhoto playerId={player.PLAYER_ID} name={player.PLAYER_NAME} size={44} className="shrink-0" />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-background-tertiary text-text-secondary">
              <UserRound size={20} strokeWidth={1.5} aria-hidden="true" />
            </span>
          )}

          <div className="min-w-0 flex-1">
            {player && onOpenProfile ? (
              <button
                type="button"
                onClick={() => onOpenProfile(player.PLAYER_ID)}
                title={tr ? "Oyuncu profiline git" : "Open player profile"}
                className="group inline-flex max-w-full cursor-pointer items-center justify-center gap-1 text-sm font-semibold leading-snug text-text-primary transition-colors hover:text-accent-blue md:justify-start"
              >
                <span className="group-hover:underline">{player.PLAYER_NAME}</span>
                <ArrowUpRight
                  size={13}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="hidden shrink-0 text-text-muted transition-colors group-hover:text-accent-blue md:inline-block"
                />
              </button>
            ) : (
              <h2 className="text-sm font-semibold leading-snug text-text-primary">
                {player?.PLAYER_NAME ?? (tr ? "Oyuncu seçilmedi" : "No player selected")}
              </h2>
            )}

            <p className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-xs tabular-nums text-text-secondary md:justify-start">
              {teamAbbr && (
                <span
                  className="inline-flex items-center gap-1"
                  title={multiTeamLabel ? `${multiTeamLabel} (${season})` : undefined}
                >
                  <TeamLogo abbr={teamAbbr} name={teamName || teamAbbr} size={14} />
                  <span className="font-medium text-text-primary">
                    <span className="md:hidden">{teamAbbr}</span>
                    <span className="hidden md:inline">{multiTeamLabel ?? teamName}</span>
                  </span>
                </span>
              )}
            </p>

            {player && !avgs && (
              <p className="mt-1 text-xs text-text-muted">
                {tr ? `${season} sezonunda veri yok` : `No data for ${season}`}
              </p>
            )}
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          aria-expanded={open}
          aria-label={tr ? `${slot}: oyuncuyu değiştir` : `${slot}: change player`}
          title={tr ? "Oyuncuyu değiştir" : "Change player"}
          onClick={() => setOpen((o) => !o)}
          className="h-8 shrink-0 px-2.5"
        >
          <Search size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>{player ? (tr ? "Değiştir" : "Change") : t.compare.selectPlayer}</span>
        </Button>
      </div>

      {open && (
        <div className="absolute inset-x-0 top-full z-dropdown mt-1 rounded border border-border-light bg-background-primary shadow-sm p-2.5 shadow-md">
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
              className="h-9 w-full rounded border border-border-light bg-background-primary shadow-sm pl-8 pr-8 text-xs text-text-primary outline-none focus:border-border-focus"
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
                {tr
                  ? `"${query}" ile eşleşen oyuncu bulunamadı.`
                  : `No players found matching "${query}".`}
              </li>
            ) : (
              results.map((p) => {
                const pAvg = seasonAverages[String(p.PLAYER_ID)]?.[season];
                const pTeam = getPlayerTeamAbbr(p, pAvg, season);
                const pPos = p.OFFICIAL_POSITION || p.POSITION_GROUP;
                const subMeta = [
                  pPos,
                  pAvg?.PTS != null ? `${pAvg.PTS.toFixed(1)} PTS` : null,
                ]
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
    </Card>
  );
}
