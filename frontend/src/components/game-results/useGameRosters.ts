import { useEffect, useState } from "react";
import type { TeamRosterEntry } from "../../types/gameFeed";
import { loadPrivateApi, loadPrivateApiFresh } from "../../lib/dataCache";
import { formatInjuryReason, statusLabel } from "../../lib/injuryReason";

export type PositionGroup = "guard" | "forward" | "center";

export interface InjuryBadge {
  status: string;
  label: string;
  variant: "success" | "error" | "warning" | "neutral";
  reason?: string;
}

/**
 * Team rosters, position groups and the day's injury report for a game page. Pre-game panels list
 * them; a live game also uses the roster to match ESPN players to NBA ids (photos, links).
 */
export function useGameRosters(enabled: boolean, season: string, gameDate: string, tr: boolean) {
  // Rosters, positions and injuries (pre-game panels; live games also use the roster to match photos).
  const [teamRosters, setTeamRosters] = useState<TeamRosterEntry[]>([]);
  const [playerPositions, setPlayerPositions] = useState<Record<number, PositionGroup>>({});
  const [rostersLoadedKey, setRostersLoadedKey] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState(false);
  const [rosterRetry, setRosterRetry] = useState(0);
  const [injuries, setInjuries] = useState<Record<string, { status: string; reason?: string }>>({});
  // null when the report is known; otherwise why statuses cannot be shown (never display everyone as active)
  const [injuryUnavailable, setInjuryUnavailable] = useState<string | null>(null);
  const [notFiled, setNotFiled] = useState<Set<string>>(new Set());

  const rosterKey = `${season}|${gameDate}`;

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    Promise.all([
      loadPrivateApi<TeamRosterEntry[]>(`/frontend-data-api/team-rosters?season=${encodeURIComponent(season)}`),
      loadPrivateApi<Array<{ PLAYER_ID: number; POSITION_GROUP?: string; OFFICIAL_POSITION?: string }>>(
        "/frontend-data-api/player-profiles"
      ).catch(() => []),
      // Same daily report as the injuries page and the draft (the static site exports this one).
      loadPrivateApiFresh<{
        players?: Array<{ player_name: string; team: string; status: string; reason?: string }>;
        not_filed?: string[];
        error?: string | null;
      }>(
        `/frontend-data-api/injuries?season=${encodeURIComponent(season)}&date=${encodeURIComponent(gameDate.slice(0, 10))}`
      ).catch((e: Error) => ({ players: [], not_filed: [], error: e.message })),
    ])
      .then(([rosterData, profileData, injuryData]) => {
        if (!active) return;
        setRosterError(false);
        setTeamRosters(rosterData || []);

        const posMap: Record<number, PositionGroup> = {};
        (profileData || []).forEach((p) => {
          const raw = (p.POSITION_GROUP || p.OFFICIAL_POSITION || "").toUpperCase();
          if (raw.includes("GUARD") || raw === "G") {
            posMap[p.PLAYER_ID] = "guard";
          } else if (raw.includes("BIG") || raw === "C" || raw.includes("CENTER")) {
            posMap[p.PLAYER_ID] = "center";
          } else {
            posMap[p.PLAYER_ID] = "forward";
          }
        });
        setPlayerPositions(posMap);

        const map: Record<string, { status: string; reason?: string }> = {};
        (injuryData?.players ?? []).forEach((e) => {
          const key = `${e.team}_${e.player_name.toLowerCase().trim()}`;
          map[key] = { status: e.status, reason: e.reason };
          // Also store by name only as fallback
          map[e.player_name.toLowerCase().trim()] = { status: e.status, reason: e.reason };
        });
        setInjuries(map);
        setInjuryUnavailable(injuryData?.error ?? null);
        setNotFiled(new Set(injuryData?.not_filed ?? []));
      })
      .catch(() => {
        if (!active) return;
        setRosterError(true);
        setTeamRosters([]);
        setInjuries({});
        setInjuryUnavailable(tr ? "Kadro verisi yüklenemedi" : "Roster data could not be loaded");
      })
      .finally(() => {
        if (active) setRostersLoadedKey(rosterKey);
      });

    return () => {
      active = false;
    };
    // tr only feeds the fallback message; rosterRetry re-runs the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, season, gameDate, rosterKey, rosterRetry]);

  const injuryOf = (team: string, playerName: string): InjuryBadge => {
    const trLang = tr;
    const key = `${team}_${playerName.toLowerCase().trim()}`;
    const item = injuries[key] || injuries[playerName.toLowerCase().trim()];
    const active = (reason?: string) => ({
      status: "Active",
      label: statusLabel("Available", trLang),
      variant: "success" as const,
      reason: reason ? formatInjuryReason(reason, trLang) : undefined,
    });
    if (injuryUnavailable) {
      return { status: "Unknown", label: trLang ? "Bilinmiyor" : "Unknown", variant: "neutral" as const, reason: injuryUnavailable };
    }
    if (!item) {
      if (notFiled.has(team)) {
        return {
          status: "Unknown",
          label: trLang ? "Rapor yok" : "Not filed",
          variant: "neutral" as const,
          reason: trLang ? "Takım sakatlık raporunu henüz vermedi" : "Team has not filed its report yet",
        };
      }
      return active();
    }
    const s = item.status.toLowerCase();
    const reason = formatInjuryReason(item.reason, trLang);
    if (s.includes("out")) {
      return { status: "Out", label: statusLabel("Out", trLang), variant: "error" as const, reason };
    }
    if (s.includes("doubtful")) {
      return { status: "Questionable", label: statusLabel("Doubtful", trLang), variant: "warning" as const, reason };
    }
    if (s.includes("questionable")) {
      return { status: "Questionable", label: statusLabel("Questionable", trLang), variant: "warning" as const, reason };
    }
    if (s.includes("probable")) {
      return { ...active(item.reason), label: statusLabel("Probable", trLang) };
    }
    return active(item.reason);
  };


  return {
    rosters: teamRosters,
    positions: playerPositions,
    loading: enabled && rostersLoadedKey !== rosterKey,
    error: rosterError,
    retry: () => {
      setRostersLoadedKey(null);
      setRosterRetry((n) => n + 1);
    },
    injuryOf,
  };
}
