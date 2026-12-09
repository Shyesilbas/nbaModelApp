import type { LiveGameDetail } from "../../api/liveGame";

/** Unanswered points by the side that scored last, shown once it reaches 6. */
export function currentRun(game: LiveGameDetail): { teamId: string; points: number } | null {
  const scoring = game.plays.filter((p) => p.scoring && p.points > 0 && p.teamId);
  if (scoring.length === 0) return null;
  const teamId = scoring[scoring.length - 1].teamId!;
  let points = 0;
  for (let i = scoring.length - 1; i >= 0 && scoring[i].teamId === teamId; i -= 1) points += scoring[i].points;
  return points >= 6 ? { teamId, points } : null;
}
