import { useTheme } from "../../context/useTheme";
import { readableTeamColor } from "../../lib/nbaTeams";

/** Both teams' chances as one bar, away on the left: the favorite in its team color, the rest in a fill tone. */
export function WinChanceBar({
  awayAbbr,
  homeAbbr,
  homeProb,
  className = "h-2",
}: {
  awayAbbr: string;
  homeAbbr: string;
  homeProb: number;
  className?: string;
}) {
  const { theme } = useTheme();
  const homeFav = homeProb >= 0.5;
  const color = readableTeamColor(homeFav ? homeAbbr : awayAbbr, theme);
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-background-tertiary ${className}`} aria-hidden="true">
      <div style={{ width: `${(1 - homeProb) * 100}%`, backgroundColor: homeFav ? undefined : color }} />
      <div style={{ width: `${homeProb * 100}%`, backgroundColor: homeFav ? color : undefined }} />
    </div>
  );
}
