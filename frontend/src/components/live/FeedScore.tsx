import type { LiveTeam } from "../../api/liveGame";
import type { FeedEntry } from "./feed";

/** Running score on a feed card ("NOP 104-106 BKN"); the side that just scored is set bold. */
export function FeedScore({ entry, away, home }: { entry: FeedEntry; away: LiveTeam; home: LiveTeam }) {
  const scored = entry.points > 0 ? entry.teamId : null;
  const strong = (teamId: string) => (scored === teamId ? "font-semibold text-text-primary" : undefined);
  return (
    <>
      <span className={strong(away.id)}>
        {away.abbr} {entry.awayScore}
      </span>
      -
      <span className={strong(home.id)}>
        {entry.homeScore} {home.abbr}
      </span>
    </>
  );
}
