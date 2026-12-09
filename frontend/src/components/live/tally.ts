import type { LivePlay } from "../../api/liveGame";

/** Running per-player counts built from the plays, so any moment of the game can be read back. */
export interface Counts {
  pts: number;
  fgm: number;
  fga: number;
  fg3m: number;
  fg3a: number;
  ftm: number;
  fta: number;
  oreb: number;
  dreb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
}

const empty = (): Counts => ({
  pts: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0,
  oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
});

export const isFreeThrow = (p: LivePlay) => /free throw/i.test(p.type);
export const isShot = (p: LivePlay) => p.shooting && !isFreeThrow(p);
export const isRebound = (p: LivePlay) => /rebound/i.test(p.type);
export const isTurnover = (p: LivePlay) => /turnover/i.test(p.type);
export const isFoul = (p: LivePlay) => /foul/i.test(p.type) && !isTurnover(p);
export const isBlocked = (p: LivePlay) => isShot(p) && !p.scoring && /\bblocks\b/i.test(p.text);

export class Tally {
  private readonly counts = new Map<string, Counts>();

  get(id: string | undefined | null): Counts {
    if (!id) return empty();
    let c = this.counts.get(id);
    if (!c) {
      c = empty();
      this.counts.set(id, c);
    }
    return c;
  }

  /** A copy of one player's counts as they stand now. */
  snapshot(id: string | undefined | null): Counts {
    return { ...this.get(id) };
  }

  entries(): [string, Counts][] {
    return [...this.counts.entries()];
  }

  apply(p: LivePlay): void {
    const [a0, a1] = p.athleteIds;
    if (isFreeThrow(p)) {
      if (!a0) return;
      const c = this.get(a0);
      c.fta += 1;
      if (p.scoring) {
        c.ftm += 1;
        c.pts += p.points;
      }
    } else if (isShot(p)) {
      if (!a0) return;
      const c = this.get(a0);
      const three = p.pointsAttempted === 3;
      c.fga += 1;
      if (three) c.fg3a += 1;
      if (p.scoring) {
        c.fgm += 1;
        c.pts += p.points;
        if (three) c.fg3m += 1;
        if (a1) this.get(a1).ast += 1;
      } else if (a1 && isBlocked(p)) {
        this.get(a1).blk += 1;
      }
    } else if (isRebound(p)) {
      if (a0) this.get(a0)[/offensive/i.test(p.type) ? "oreb" : "dreb"] += 1;
    } else if (isTurnover(p)) {
      if (a0) this.get(a0).tov += 1;
      if (a1) this.get(a1).stl += 1;
    } else if (isFoul(p) && !/technical/i.test(p.type)) {
      if (a0) this.get(a0).pf += 1;
    }
  }
}
