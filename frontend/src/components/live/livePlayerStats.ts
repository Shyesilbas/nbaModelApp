import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { shotKind, type FeedEntry, type ShotKind } from "./feed";
import { isBlocked, isShot, Tally, type Counts } from "./tally";

export interface LiveShotPoint {
  id: string;
  x: number;
  y: number;
  made: boolean;
  three: boolean;
  shot: ShotKind;
  distance: number | null;
  period: number;
  clock: string;
  athleteId: string | null;
  athleteName: string;
  teamId: string | null;
  blocked: boolean;
}

export interface PlayerStint {
  startElapsed: number;
  endElapsed: number;
  plusMinus: number;
}

export interface PeriodLine {
  period: number;
  counts: Counts;
}

export interface ShotTypeSplit {
  shot: ShotKind;
  made: number;
  attempts: number;
}

export type ShotZoneKey = "rim" | "paint" | "midrange" | "three";

export interface ShotZoneSplit {
  zone: ShotZoneKey;
  made: number;
  attempts: number;
}

export type PlayerEntryRole = "actor" | "assist" | "block" | "rebound" | "steal" | "subIn" | "subOut";

export interface PlayerFeedItem {
  entry: FeedEntry;
  roles: PlayerEntryRole[];
}

export interface AssistPairRow {
  athleteId: string;
  name: string;
  assists: number;
  points: number;
  threes: number;
}

export interface AssistBreakdown {
  totalAssists: number;
  pointsCreated: number;
  twoPtAssists: number;
  threePtAssists: number;
  byRecipient: AssistPairRow[];
  assistedFgm: number;
  unassistedFgm: number;
  byPasser: AssistPairRow[];
}

export interface LivePlayerGameStats {
  athlete: LiveAthlete;
  counts: Counts;
  minutesDisplay: string;
  plusMinus: number | null;
  onFloor: boolean;
  efgPct: number | null;
  tsPct: number | null;
  gameScore: number;
  astToRatio: number | null;
  periods: PeriodLine[];
  shotTypes: ShotTypeSplit[];
  zones: ShotZoneSplit[];
  assists: AssistBreakdown;
  shots: LiveShotPoint[];
  stints: PlayerStint[];
  gameElapsed: number;
  feedItems: PlayerFeedItem[];
}

export function extractShotPoints(
  game: LiveGameDetail,
  filter?: { athleteId?: string; teamId?: string },
): LiveShotPoint[] {
  const out: LiveShotPoint[] = [];
  for (const p of game.plays) {
    if (!isShot(p) || !p.coordinate) continue;
    const a0 = p.athleteIds[0] ?? null;
    if (filter?.athleteId && a0 !== filter.athleteId) continue;
    if (filter?.teamId && p.teamId !== filter.teamId) continue;
    out.push({
      id: p.id,
      x: p.coordinate.x,
      y: p.coordinate.y,
      made: p.scoring,
      three: p.pointsAttempted === 3,
      shot: shotKind(p),
      distance: p.distance,
      period: p.period,
      clock: p.clock,
      athleteId: a0,
      athleteName: a0 ? game.athletes[a0]?.shortName ?? "" : "",
      teamId: p.teamId,
      blocked: isBlocked(p),
    });
  }
  return out;
}

const formatClockSeconds = (totalSec: number): string => {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
};

const parseEspnNum = (v: string | undefined): number | null => {
  if (v == null || v === "" || v === "--") return null;
  const n = Number(v.replace("+", ""));
  return Number.isFinite(n) ? n : null;
};

/** Track floor time, stints, current on-court state, and plus/minus from the play stream. */
function floorTracking(
  game: LiveGameDetail,
  athleteId: string,
): { seconds: number; plusMinus: number; onFloor: boolean; stints: PlayerStint[]; gameElapsed: number } {
  const athlete = game.athletes[athleteId];
  if (!athlete) return { seconds: 0, plusMinus: 0, onFloor: false, stints: [], gameElapsed: 0 };

  const onFloorMap = new Map<string, Set<string>>();
  for (const a of Object.values(game.athletes)) {
    if (!a.starter) continue;
    const set = onFloorMap.get(a.teamId) ?? new Set<string>();
    set.add(a.id);
    onFloorMap.set(a.teamId, set);
  }

  let clock = 0;
  let seconds = 0;
  let prevHome = 0;
  let prevAway = 0;
  let plusMinus = 0;
  const isHome = athlete.teamId === game.home.id;

  const isPlayerOnFloor = () => onFloorMap.get(athlete.teamId)?.has(athleteId) ?? false;
  const stints: PlayerStint[] = [];
  let activeStint: PlayerStint | null = isPlayerOnFloor()
    ? { startElapsed: 0, endElapsed: 0, plusMinus: 0 }
    : null;

  for (const p of game.plays) {
    const dt = Math.max(0, p.elapsed - clock);
    clock = Math.max(clock, p.elapsed);

    if (isPlayerOnFloor()) {
      seconds += dt;
      if (!activeStint) activeStint = { startElapsed: clock - dt, endElapsed: clock, plusMinus: 0 };
      activeStint.endElapsed = clock;
    }

    const dHome = p.homeScore - prevHome;
    const dAway = p.awayScore - prevAway;
    if ((dHome !== 0 || dAway !== 0) && isPlayerOnFloor()) {
      const delta = isHome ? dHome - dAway : dAway - dHome;
      plusMinus += delta;
      if (activeStint) activeStint.plusMinus += delta;
    }
    prevHome = p.homeScore;
    prevAway = p.awayScore;

    const wasOn = isPlayerOnFloor();
    const [a0, a1] = p.athleteIds;
    if (p.type === "Substitution" && a0) {
      const team = game.athletes[a0]?.teamId;
      if (!team) continue;
      const set = onFloorMap.get(team) ?? new Set<string>();
      if (a1) set.delete(a1);
      set.add(a0);
      onFloorMap.set(team, set);
    } else {
      for (const id of p.athleteIds) {
        const team = game.athletes[id]?.teamId;
        const set = team ? onFloorMap.get(team) : undefined;
        if (set && !set.has(id) && set.size < 5) set.add(id);
      }
    }
    const nowOn = isPlayerOnFloor();
    if (wasOn && !nowOn && activeStint) {
      activeStint.endElapsed = clock;
      if (activeStint.endElapsed > activeStint.startElapsed) stints.push(activeStint);
      activeStint = null;
    } else if (!wasOn && nowOn && !activeStint) {
      activeStint = { startElapsed: clock, endElapsed: clock, plusMinus: 0 };
    }
  }

  if (activeStint) {
    activeStint.endElapsed = clock;
    if (activeStint.endElapsed > activeStint.startElapsed) stints.push(activeStint);
  }

  return { seconds, plusMinus, onFloor: isPlayerOnFloor(), stints, gameElapsed: clock };
}

function classifyZone(three: boolean, distance: number | null, kind: ShotKind): ShotZoneKey {
  if (three) return "three";
  if (distance != null) {
    if (distance <= 4) return "rim";
    if (distance <= 14) return "paint";
    return "midrange";
  }
  if (kind === "dunk" || kind === "alleyoop" || kind === "layup" || kind === "tip") return "rim";
  if (kind === "hook" || kind === "floater") return "paint";
  return "midrange";
}

function rolesForEntry(e: FeedEntry, athleteId: string): PlayerEntryRole[] {
  const roles: PlayerEntryRole[] = [];
  if (e.kind === "shot") {
    if (e.actor.athleteId === athleteId) roles.push("actor");
    if (e.assist?.athleteId === athleteId) roles.push("assist");
    if (e.block?.athleteId === athleteId) roles.push("block");
    if (e.rebound?.athleteId === athleteId) roles.push("rebound");
  } else if (e.kind === "freeThrows") {
    if (e.actor.athleteId === athleteId) roles.push("actor");
    if (e.rebound?.athleteId === athleteId) roles.push("rebound");
  } else if (e.kind === "turnover") {
    if (e.actor?.athleteId === athleteId) roles.push("actor");
    if (e.steal?.athleteId === athleteId) roles.push("steal");
  } else if (e.kind === "substitution") {
    if (e.inIds.includes(athleteId)) roles.push("subIn");
    if (e.outIds.includes(athleteId)) roles.push("subOut");
  } else if (e.actor?.athleteId === athleteId) {
    roles.push("actor");
  }
  return roles;
}

export function computeLivePlayerStats(
  game: LiveGameDetail,
  athleteId: string,
  entries: FeedEntry[],
): LivePlayerGameStats | null {
  const athlete = game.athletes[athleteId];
  if (!athlete) return null;

  const totalTally = new Tally();
  const periodTallies = new Map<number, Tally>();
  const shotTypeMap = new Map<ShotKind, { made: number; attempts: number }>();
  const zoneMap = new Map<ShotZoneKey, { made: number; attempts: number }>();
  const recipientMap = new Map<string, AssistPairRow>();
  const passerMap = new Map<string, AssistPairRow>();
  let pointsCreated = 0;
  let twoPtAssists = 0;
  let threePtAssists = 0;
  let assistedFgm = 0;
  let unassistedFgm = 0;
  const periodsSeen = new Set<number>();

  for (const p of game.plays) {
    periodsSeen.add(p.period);
    totalTally.apply(p);

    let pt = periodTallies.get(p.period);
    if (!pt) {
      pt = new Tally();
      periodTallies.set(p.period, pt);
    }
    pt.apply(p);

    if (isShot(p)) {
      const [shooterId, assisterId] = p.athleteIds;
      const isThree = p.pointsAttempted === 3;
      const pts = p.scoring ? p.points || (isThree ? 3 : 2) : 0;

      if (shooterId === athleteId) {
        const kind = shotKind(p);
        const prevKind = shotTypeMap.get(kind) ?? { made: 0, attempts: 0 };
        prevKind.attempts += 1;
        if (p.scoring) prevKind.made += 1;
        shotTypeMap.set(kind, prevKind);

        const zone = classifyZone(isThree, p.distance, kind);
        const prevZone = zoneMap.get(zone) ?? { made: 0, attempts: 0 };
        prevZone.attempts += 1;
        if (p.scoring) prevZone.made += 1;
        zoneMap.set(zone, prevZone);

        if (p.scoring) {
          if (assisterId) {
            assistedFgm += 1;
            const prev = passerMap.get(assisterId) ?? {
              athleteId: assisterId,
              name: game.athletes[assisterId]?.shortName ?? "",
              assists: 0,
              points: 0,
              threes: 0,
            };
            prev.assists += 1;
            prev.points += pts;
            if (isThree) prev.threes += 1;
            passerMap.set(assisterId, prev);
          } else {
            unassistedFgm += 1;
          }
        }
      }

      if (p.scoring && assisterId === athleteId && shooterId) {
        pointsCreated += pts;
        if (isThree) threePtAssists += 1;
        else twoPtAssists += 1;
        const prev = recipientMap.get(shooterId) ?? {
          athleteId: shooterId,
          name: game.athletes[shooterId]?.shortName ?? "",
          assists: 0,
          points: 0,
          threes: 0,
        };
        prev.assists += 1;
        prev.points += pts;
        if (isThree) prev.threes += 1;
        recipientMap.set(shooterId, prev);
      }
    }
  }

  const counts = totalTally.snapshot(athleteId);
  const floor = floorTracking(game, athleteId);

  const espnMin = athlete.stats?.MIN;
  const minutesDisplay = espnMin && espnMin !== "--" ? espnMin : formatClockSeconds(floor.seconds);
  const espnPm = parseEspnNum(athlete.stats?.["+/-"]);
  const plusMinus = espnPm ?? (floor.seconds > 0 || counts.fga > 0 || counts.fta > 0 ? floor.plusMinus : null);

  const efgPct = counts.fga > 0 ? (counts.fgm + 0.5 * counts.fg3m) / counts.fga : null;
  const tsDenom = 2 * (counts.fga + 0.44 * counts.fta);
  const tsPct = tsDenom > 0 ? counts.pts / tsDenom : null;
  const gameScore =
    counts.pts +
    0.4 * counts.fgm -
    0.7 * counts.fga -
    0.4 * (counts.fta - counts.ftm) +
    0.7 * counts.oreb +
    0.3 * counts.dreb +
    counts.stl +
    0.7 * counts.ast +
    0.7 * counts.blk -
    0.4 * counts.pf -
    counts.tov;
  const astToRatio = counts.tov > 0 ? counts.ast / counts.tov : counts.ast > 0 ? counts.ast : null;

  const periods: PeriodLine[] = [...periodsSeen]
    .sort((a, b) => a - b)
    .map((period) => ({
      period,
      counts: periodTallies.get(period)?.snapshot(athleteId) ?? totalTally.snapshot(null),
    }));

  const shotTypes: ShotTypeSplit[] = [...shotTypeMap.entries()]
    .map(([shot, v]) => ({ shot, ...v }))
    .sort((a, b) => b.attempts - a.attempts || b.made - a.made);

  const zoneOrder: ShotZoneKey[] = ["rim", "paint", "midrange", "three"];
  const zones: ShotZoneSplit[] = zoneOrder
    .filter((z) => zoneMap.has(z))
    .map((zone) => ({ zone, ...zoneMap.get(zone)! }));

  const feedItems: PlayerFeedItem[] = [];
  for (const entry of entries) {
    const roles = rolesForEntry(entry, athleteId);
    if (roles.length > 0) feedItems.push({ entry, roles });
  }

  const sortPairs = (m: Map<string, AssistPairRow>) =>
    [...m.values()].sort((a, b) => b.assists - a.assists || b.points - a.points);

  const assists: AssistBreakdown = {
    totalAssists: twoPtAssists + threePtAssists,
    pointsCreated,
    twoPtAssists,
    threePtAssists,
    byRecipient: sortPairs(recipientMap),
    assistedFgm,
    unassistedFgm,
    byPasser: sortPairs(passerMap),
  };

  return {
    athlete,
    counts,
    minutesDisplay,
    plusMinus,
    onFloor: game.status.state === "in" && floor.onFloor,
    efgPct,
    tsPct,
    gameScore,
    astToRatio,
    periods,
    shotTypes,
    zones,
    assists,
    shots: extractShotPoints(game, { athleteId }),
    stints: floor.stints,
    gameElapsed: floor.gameElapsed,
    feedItems,
  };
}
