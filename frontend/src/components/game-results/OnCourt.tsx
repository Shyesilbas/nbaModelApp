import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import { getTeamShortName } from "../../lib/nbaTeams";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";

/** The ten players on the floor right now with fouls and points; nothing before ESPN marks them. */
export function OnCourt({
  game,
  photoFor,
  onSelectAthlete,
}: {
  game: LiveGameDetail;
  photoFor: (a: LiveAthlete | undefined) => { playerId: number; src: string | null };
  onSelectAthlete: (athleteId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const stat = (a: LiveAthlete, key: string) => Number(a.stats?.[key]) || 0;
  const on = (teamId: string) =>
    Object.values(game.athletes)
      .filter((a) => a.teamId === teamId && a.onCourt)
      .sort((a, b) => stat(b, "PTS") - stat(a, "PTS"));
  if (game.status.state !== "in" || (on(game.away.id).length === 0 && on(game.home.id).length === 0)) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Sahadakiler" : "On the floor"}</h2>
        <span className="text-xs text-text-secondary">{tr ? "Faul ve sayı" : "Fouls and points"}</span>
      </div>
      {[game.away, game.home].map((team) => (
        <div key={team.id}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <TeamLogo abbr={team.abbr} name={team.name} size={24} />
            {getTeamShortName(team.abbr, team.name)}
          </h3>
          <ul className="divide-y divide-border-light">
            {on(team.id).map((a) => {
              const photo = photoFor(a);
              const fouls = stat(a, "PF");
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onSelectAthlete(a.id)}
                    className="group flex w-full cursor-pointer items-center gap-3 rounded py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                  >
                    <PlayerPhoto playerId={photo.playerId} src={photo.src} name={a.name} size={32} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary group-hover:underline">{a.name}</span>
                    <span
                      className={`text-xs tabular-nums ${fouls >= 5 ? "font-semibold text-status-error-text" : "text-text-secondary"}`}
                      aria-label={`${fouls} ${tr ? "faul" : "fouls"}`}
                    >
                      {fouls} F
                    </span>
                    <span className="w-7 text-right text-base font-semibold tabular-nums text-text-primary">{stat(a, "PTS")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
