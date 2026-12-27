import { useLanguage } from "../../context/useLanguage";
import { formatInjuryReason, statusLabel } from "../../lib/injuryReason";
import { reportLocalClock } from "../../lib/injuryTime";
import { InjuryChangesList } from "./InjuryChangesList";
import type { InjuryReportSummary } from "./InjuryReportPanel";
import { INJURY_TONE, type TeamInfo } from "./types";

/** Statuses worth listing, most certain absence first. */
const MISSING = ["Out", "Doubtful", "Questionable"];

/** Who will or may miss the game, from the official injury report the forecast used. */
export function MissingPlayers({ report, homeInfo, awayInfo }: { report: InjuryReportSummary | null | undefined; homeInfo: TeamInfo; awayInfo: TeamInfo }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const clock = report && reportLocalClock(report.published_et);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kimler yok?" : "Who is out?"}</h2>
        {report && (
          <span className="text-xs tabular-nums text-text-secondary">
            {tr ? "Resmî rapor" : "Official report"}
            {clock && `, ${clock}${tr ? "" : " TRT"}`}
          </span>
        )}
      </div>
      {!report ? (
        <p className="text-sm text-text-secondary">
          {tr
            ? "Bu maç için henüz resmî sakatlık raporu yok; kadrolar son maçlara göre varsayıldı."
            : "No official injury report yet; lineups are assumed from recent games."}
        </p>
      ) : (
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {[awayInfo, homeInfo].map((team) => {
            const rows = report.players
              .filter((p) => p.team === team.abbr && MISSING.includes(p.status))
              .sort((a, b) => MISSING.indexOf(a.status) - MISSING.indexOf(b.status));
            return (
              <div key={team.abbr}>
                <h3 className="text-xs font-medium text-text-secondary">{team.name}</h3>
                {report.submitted[team.abbr] === false ? (
                  <p className="py-2.5 text-sm text-text-secondary">{tr ? "Raporunu henüz vermedi." : "Has not filed its report yet."}</p>
                ) : rows.length === 0 ? (
                  <p className="py-2.5 text-sm text-text-secondary">{tr ? "Eksik oyuncu yok." : "Nobody is missing."}</p>
                ) : (
                  <ul className="divide-y divide-border-light">
                    {rows.map((p) => (
                      <li key={p.player_name} className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="min-w-0 text-sm font-semibold text-text-primary">
                          {p.player_name}
                          {p.status !== "Out" && (
                            <span className={`ml-1.5 text-xs font-medium ${INJURY_TONE[p.status]}`}>{statusLabel(p.status, tr)}</span>
                          )}
                        </span>
                        <span className="text-right text-xs text-text-secondary">{p.reason ? formatInjuryReason(p.reason, tr) : ""}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      {report?.changes && report.changes.length > 0 && <InjuryChangesList changes={report.changes} />}
    </section>
  );
}
