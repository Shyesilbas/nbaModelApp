import type { LiveGameDetail, LivePlay } from "../../api/liveGame";
import { isFoul, isFreeThrow, isRebound, isShot, isTurnover, Tally, type Counts } from "./tally";

/**
 * The play-by-play folded into feed entries: a missed shot carries the rebound that followed it, a
 * trip to the line is one entry, a made shot followed by its and-one free throw is one entry, a
 * turnover carries the steal. Every entry keeps the players' running numbers as they stood then.
 */

export type ShotKind =
  | "three" | "dunk" | "alleyoop" | "layup" | "tip" | "hook" | "floater" | "fadeaway"
  | "stepback" | "pullup" | "jumper";

export interface FeedPerson {
  athleteId: string | null;
  teamId: string | null;
  counts: Counts;
}

export interface FeedRebound extends FeedPerson {
  offensive: boolean;
}

interface Base {
  id: string;
  playIds: string[];
  period: number;
  clock: string;
  teamId: string | null;
  homeScore: number;
  awayScore: number;
  /** Points this entry added. */
  points: number;
}

export interface ShotEntry extends Base {
  kind: "shot";
  actor: FeedPerson;
  made: boolean;
  three: boolean;
  shot: ShotKind;
  distance: number | null;
  assist: FeedPerson | null;
  block: FeedPerson | null;
  rebound: FeedRebound | null;
  /** And-one free throw after a made shot. */
  andOne: { made: boolean } | null;
}

export interface FreeThrowEntry extends Base {
  kind: "freeThrows";
  actor: FeedPerson;
  made: number;
  attempts: number;
  technical: boolean;
  rebound: FeedRebound | null;
}

export interface TurnoverEntry extends Base {
  kind: "turnover";
  actor: FeedPerson | null;
  steal: FeedPerson | null;
  label: string;
}

export interface NoteEntry extends Base {
  kind: "foul" | "timeout" | "substitution" | "period" | "rebound" | "other";
  actor: FeedPerson | null;
  /** Substitution: players in and out (several at one stoppage are merged). */
  inIds: string[];
  outIds: string[];
  play: LivePlay;
}

export type FeedEntry = ShotEntry | FreeThrowEntry | TurnoverEntry | NoteEntry;

export function shotKind(p: LivePlay): ShotKind {
  const t = p.type.toLowerCase();
  if (p.pointsAttempted === 3) return "three";
  if (t.includes("alley oop")) return "alleyoop";
  if (t.includes("dunk")) return "dunk";
  if (t.includes("tip")) return "tip";
  if (t.includes("layup") || t.includes("finger roll")) return "layup";
  if (t.includes("hook")) return "hook";
  if (t.includes("floating")) return "floater";
  if (t.includes("fade")) return "fadeaway";
  if (t.includes("step back")) return "stepback";
  if (t.includes("pullup")) return "pullup";
  return "jumper";
}

const isTeamOffensiveRebound = (p: LivePlay) =>
  isRebound(p) && /offensive/i.test(p.type) && p.athleteIds.length === 0;

const isIntermediateFreeThrow = (p: LivePlay) => {
  const m = p.type.match(/(\d+)\s+of\s+(\d+)/i);
  return m ? Number(m[1]) < Number(m[2]) : false;
};

export function buildFeed(game: LiveGameDetail): FeedEntry[] {
  const plays = game.plays;
  const tally = new Tally();
  const consumed = new Set<number>();
  const athleteTeam = (id: string | undefined) => (id ? game.athletes[id]?.teamId ?? null : null);
  const person = (id: string | undefined): FeedPerson | null =>
    id ? { athleteId: id, teamId: athleteTeam(id), counts: tally.snapshot(id) } : null;
  // ESPN now and then sends a shot or free throw without its shooter: credit the team, never crash.
  const shooter = (id: string | undefined, teamId: string | null): FeedPerson =>
    person(id) ?? { athleteId: null, teamId, counts: tally.snapshot(null) };
  const base = (p: LivePlay, ids: string[], points: number): Base => ({
    id: p.id,
    playIds: ids,
    period: p.period,
    clock: p.clock,
    teamId: p.teamId,
    homeScore: p.homeScore,
    awayScore: p.awayScore,
    points,
  });

  /** The rebound right after a miss, if there is one (team rebounds included). */
  const takeRebound = (i: number): { rebound: FeedRebound; play: LivePlay } | null => {
    const next = plays[i];
    if (!next || !isRebound(next)) return null;
    tally.apply(next);
    const id = next.athleteIds[0];
    return {
      play: next,
      rebound: {
        athleteId: id ?? null,
        teamId: id ? athleteTeam(id) : next.teamId,
        counts: tally.snapshot(id),
        offensive: /offensive/i.test(next.type),
      },
    };
  };

  const out: FeedEntry[] = [];
  let i = 0;
  while (i < plays.length) {
    if (consumed.has(i)) {
      i += 1;
      continue;
    }
    const p = plays[i];
    const [a0, a1] = p.athleteIds;

    if (isShot(p)) {
      tally.apply(p);
      const ids = [p.id];
      let points = p.points;
      let andOne: ShotEntry["andOne"] = null;
      let rebound: FeedRebound | null = null;
      let last = p;
      i += 1;
      if (p.scoring) {
        // ESPN often logs the Shooting Foul (or a substitution/timeout) between a made basket and
        // its and-one free throw at the exact same clock; look ahead at the same clock to fold it.
        let ftIdx = -1;
        for (let j = i; j < plays.length; j += 1) {
          if (consumed.has(j)) continue;
          const q = plays[j];
          if (q.period !== p.period || q.clock !== p.clock) break;
          if (isShot(q) || isTurnover(q) || (isRebound(q) && q.athleteIds.length > 0)) break;
          if (isFreeThrow(q) && /1 of 1/i.test(q.type) && q.athleteIds[0] === a0) {
            ftIdx = j;
            break;
          }
        }
        if (ftIdx >= 0) {
          const ft = plays[ftIdx];
          tally.apply(ft);
          consumed.add(ftIdx);
          andOne = { made: ft.scoring };
          points += ft.points;
          ids.push(ft.id);
          last = ft;
          if (!ft.scoring) {
            const nextIdx = ftIdx + 1;
            if (!consumed.has(nextIdx)) {
              const r = takeRebound(nextIdx);
              if (r) {
                rebound = r.rebound;
                consumed.add(nextIdx);
                ids.push(r.play.id);
              }
            }
          }
        }
      } else {
        if (!consumed.has(i)) {
          const r = takeRebound(i);
          if (r) {
            rebound = r.rebound;
            consumed.add(i);
            ids.push(r.play.id);
            i += 1;
          }
        }
      }
      out.push({
        ...base(last, ids, points),
        id: p.id,
        teamId: p.teamId,
        kind: "shot",
        actor: shooter(a0, p.teamId),
        made: p.scoring,
        three: p.pointsAttempted === 3,
        shot: shotKind(p),
        distance: p.distance,
        assist: p.scoring ? person(a1) : null,
        block: !p.scoring && /\bblocks\b/i.test(p.text) ? person(a1) : null,
        rebound,
        andOne,
      });
      continue;
    }

    if (isFreeThrow(p) && a0) {
      const technical = /technical/i.test(p.type);
      const ids: string[] = [];
      let made = 0;
      let attempts = 0;
      let points = 0;
      let last = p;
      let lastIdx = i;
      const deadBallTeamRebounds: number[] = [];

      // Group every free throw of the same trip (same player, period, clock, technical flag),
      // skipping dead-ball team rebounds, substitutions, or timeouts ESPN inserts between attempts.
      for (let j = i; j < plays.length; j += 1) {
        if (consumed.has(j)) continue;
        const q = plays[j];
        if (q.period !== p.period || q.clock !== p.clock) break;
        if (isShot(q) || isTurnover(q) || (isRebound(q) && q.athleteIds.length > 0)) break;

        if (isFreeThrow(q) && q.athleteIds[0] === a0 && /technical/i.test(q.type) === technical) {
          tally.apply(q);
          consumed.add(j);
          ids.push(q.id);
          attempts += 1;
          if (q.scoring) {
            made += 1;
            points += q.points;
          }
          last = q;
          lastIdx = j;
        } else if (isTeamOffensiveRebound(q)) {
          deadBallTeamRebounds.push(j);
        }
      }

      for (const idx of deadBallTeamRebounds) {
        if (idx < lastIdx || (!last.scoring && (technical || isIntermediateFreeThrow(last)))) {
          consumed.add(idx);
          ids.push(plays[idx].id);
        }
      }

      let rebound: FeedRebound | null = null;
      if (!last.scoring && !technical && !isIntermediateFreeThrow(last)) {
        const nextIdx = lastIdx + 1;
        if (!consumed.has(nextIdx)) {
          const r = takeRebound(nextIdx);
          if (r) {
            rebound = r.rebound;
            consumed.add(nextIdx);
            ids.push(r.play.id);
          }
        }
      }

      out.push({
        ...base(last, ids, points),
        id: p.id,
        kind: "freeThrows",
        actor: shooter(a0, p.teamId),
        made,
        attempts,
        technical,
        rebound,
      });
      i += 1;
      continue;
    }

    tally.apply(p);
    i += 1;

    if (isTurnover(p)) {
      out.push({ ...base(p, [p.id], 0), kind: "turnover", actor: person(a0), steal: person(a1), label: p.type });
      continue;
    }

    if (p.type === "Substitution" && a0) {
      const prev = out[out.length - 1];
      if (prev && prev.kind === "substitution" && prev.teamId === p.teamId && prev.clock === p.clock && prev.period === p.period) {
        prev.inIds.push(a0);
        if (a1) prev.outIds.push(a1);
        prev.playIds.push(p.id);
        continue;
      }
      out.push({
        ...base(p, [p.id], 0),
        kind: "substitution",
        actor: null,
        inIds: [a0],
        outIds: a1 ? [a1] : [],
        play: p,
      });
      continue;
    }

    const kind: NoteEntry["kind"] = isFoul(p)
      ? "foul"
      : /timeout/i.test(p.type)
        ? "timeout"
        : p.type === "End Period" || p.type === "End Game"
          ? "period"
          : isRebound(p)
            ? "rebound"
            : "other";
    out.push({ ...base(p, [p.id], p.scoring ? p.points : 0), kind, actor: person(a0), inIds: [], outIds: [], play: p });
  }
  return out;
}
