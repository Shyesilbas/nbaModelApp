import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { Card, EmptyState } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import type { LivePlayerGameStats } from "./livePlayerStats";
import { SHOT_EN, SHOT_TR } from "./playText";
import { MetricBarRow, PlayerLink } from "./LivePlayerParts";
import { ZONE_EN, ZONE_TR, type Photo } from "./livePlayerFormat";

/** Breakdown tab: shots by type and zone, and who the player assisted or was assisted by. */
export function PlayerBreakdownTab({
  stats,
  game,
  athleteId,
  tr,
  onSelectAthlete,
  photoFor,
}: {
  stats: LivePlayerGameStats;
  game: LiveGameDetail;
  athleteId: string;
  tr: boolean;
  onSelectAthlete: (athleteId: string) => void;
  photoFor: (a: LiveAthlete | undefined) => Photo;
}) {
  const hasAssistSection =
    stats.assists.totalAssists > 0 || stats.assists.assistedFgm > 0 || stats.assists.unassistedFgm > 0;
  const playerLink = (id: string | null | undefined) => (
    <PlayerLink game={game} id={id} currentId={athleteId} onSelect={onSelectAthlete} />
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Card padding="none">
        <div className="px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold text-text-primary">
            {tr ? "Şut dağılımı" : "Shot breakdown"}
          </h3>
        </div>
        {stats.shotTypes.length === 0 ? (
          <div className="border-t border-border-light p-4">
            <EmptyState compact title={tr ? "Henüz saha içi şut denemesi yok." : "No field goal attempts yet."} />
          </div>
        ) : (
          <div className="divide-y divide-border-light border-t border-border-light">
            <div className="space-y-3 px-4 py-4 sm:px-5">
              <p className="text-xs font-medium text-text-tertiary">{tr ? "Şut türüne göre" : "By shot type"}</p>
              {stats.shotTypes.map((st) => (
                <MetricBarRow key={st.shot} label={(tr ? SHOT_TR : SHOT_EN)[st.shot]} made={st.made} att={st.attempts} />
              ))}
            </div>
            {stats.zones.length > 0 && (
              <div className="space-y-3 px-4 py-4 sm:px-5">
                <p className="text-xs font-medium text-text-tertiary">{tr ? "Mesafeye göre" : "By distance"}</p>
                {stats.zones.map((z) => (
                  <MetricBarRow key={z.zone} label={(tr ? ZONE_TR : ZONE_EN)[z.zone]} made={z.made} att={z.attempts} />
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <h3 className="text-sm font-semibold text-text-primary">
            {tr ? "Asist dağılımı" : "Assist breakdown"}
          </h3>
          {stats.assists.totalAssists > 0 && (
            <span className="text-xs tabular-nums text-text-tertiary">
              {stats.assists.totalAssists} {tr ? "asist" : "ast"} ·{" "}
              <span className="font-semibold text-accent-blue">
                +{stats.assists.pointsCreated} {tr ? "sayı" : "pts"}
              </span>
            </span>
          )}
        </div>
        {!hasAssistSection ? (
          <div className="border-t border-border-light p-4">
            <EmptyState compact title={tr ? "Asist kaydı yok." : "No assist data yet."} />
          </div>
        ) : (
          <div className="divide-y divide-border-light border-t border-border-light">
            <div className="px-4 py-3.5 sm:px-5">
              <p className="mb-2.5 text-xs font-medium text-text-tertiary">
                {tr ? "Kime asist yaptı" : "Assisted teammates"}
              </p>
              {stats.assists.byRecipient.length === 0 ? (
                <p className="text-xs text-text-secondary">
                  {tr ? "Henüz asist kaydı yok." : "No assists recorded yet."}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {stats.assists.byRecipient.map((row) => {
                    const targetAthlete = game.athletes[row.athleteId];
                    const targetPhoto = photoFor(targetAthlete);
                    return (
                      <div key={row.athleteId} className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <PlayerPhoto
                            playerId={targetPhoto.playerId}
                            src={targetPhoto.src}
                            name={targetAthlete?.name ?? row.name}
                            size={24}
                          />
                          {playerLink(row.athleteId)}
                        </span>
                        <span className="shrink-0 tabular-nums text-xs">
                          <span className="font-semibold text-text-primary">
                            {row.assists} {tr ? "asist" : "ast"}
                          </span>
                          <span className="ml-2 text-text-tertiary">
                            +{row.points} {tr ? "sayı" : "pts"}
                            {row.threes > 0 ? ` · ${row.threes} 3P` : ""}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-4 py-3.5 sm:px-5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-text-tertiary">
                  {tr ? "Kimden asist aldı" : "Assisted by"}
                </p>
                {stats.assists.assistedFgm + stats.assists.unassistedFgm > 0 && (
                  <span className="text-xs tabular-nums text-text-tertiary">
                    {stats.assists.assistedFgm} {tr ? "asistli" : "ast'd"} · {stats.assists.unassistedFgm}{" "}
                    {tr ? "kendi ürettiği" : "unassisted"}
                  </span>
                )}
              </div>
              {stats.assists.byPasser.length === 0 ? (
                <p className="text-xs text-text-secondary">
                  {tr ? "Asist üzerinden isabet yok." : "No assisted field goals yet."}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {stats.assists.byPasser.map((row) => {
                    const passerAthlete = game.athletes[row.athleteId];
                    const passerPhoto = photoFor(passerAthlete);
                    return (
                      <div key={row.athleteId} className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <PlayerPhoto
                            playerId={passerPhoto.playerId}
                            src={passerPhoto.src}
                            name={passerAthlete?.name ?? row.name}
                            size={24}
                          />
                          {playerLink(row.athleteId)}
                        </span>
                        <span className="shrink-0 tabular-nums text-xs">
                          <span className="font-semibold text-text-primary">
                            {row.assists} {tr ? "isabet" : "FGM"}
                          </span>
                          <span className="ml-2 text-text-tertiary">
                            {row.points} {tr ? "sayı" : "pts"}
                            {row.threes > 0 ? ` · ${row.threes} 3P` : ""}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
