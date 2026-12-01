import TeamLogo from "../TeamLogo";
import { teamFull } from "./utils";
import { useLanguage } from "../../context/useLanguage";

export interface QuarterScoresProps {
  homeAbbr: string;
  awayAbbr: string;
  homeName?: string | null;
  awayName?: string | null;
  homeQS?: number[] | null;
  awayQS?: number[] | null;
  homeScore?: number | null;
  awayScore?: number | null;
  winnerAbbr?: string | null;
  margin?: number | null;
}

export function QuarterScores({
  homeAbbr,
  awayAbbr,
  homeName,
  awayName,
  homeQS,
  awayQS,
  homeScore,
  awayScore,
  winnerAbbr,
}: QuarterScoresProps) {
  const { language } = useLanguage();
  const hasQS =
    (Array.isArray(awayQS) && awayQS.length > 0) ||
    (Array.isArray(homeQS) && homeQS.length > 0);

  if (!hasQS) return null;

  const quarters = Math.max(awayQS?.length ?? 0, homeQS?.length ?? 0);
  const cols = Array.from({ length: quarters }, (_, i) => i);

  const awayTotal = awayScore ?? awayQS?.reduce((a, b) => a + b, 0) ?? 0;
  const homeTotal = homeScore ?? homeQS?.reduce((a, b) => a + b, 0) ?? 0;
  const awayWon = winnerAbbr ? winnerAbbr === awayAbbr : awayTotal > homeTotal;
  const homeWon = winnerAbbr ? winnerAbbr === homeAbbr : homeTotal > awayTotal;

  return (
    <div className="rounded border border-border-light bg-background-primary shadow-sm p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between border-b border-border-light pb-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">
            {language === "tr" ? "Periyot Skorları" : "Quarter Scores"}
          </h3>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border-light text-text-secondary">
              <th className="pb-2 text-left text-xs font-medium min-w-36">{language === "tr" ? "Takım" : "Team"}</th>
              {cols.map((i) => {
                const label = i < 4 ? `Q${i + 1}` : quarters === 5 ? "OT" : `OT${i - 3}`;
                return (
                  <th key={i} className="w-12 pb-2 text-center text-xs font-medium sm:w-16">
                    {label}
                  </th>
                );
              })}
              <th className="w-14 pb-2 text-center text-xs font-semibold text-text-primary sm:w-16">
                {language === "tr" ? "Toplam" : "Total"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {/* Away Team (First Row) */}
            <tr>
              <td className="py-2.5 text-left">
                <div className="flex items-center gap-2">
                  <TeamLogo abbr={awayAbbr} name={awayName} size={20} />
                  <span className={`text-xs font-semibold ${awayWon ? "text-text-primary" : "text-text-secondary"}`}>
                    {teamFull(awayAbbr, awayName)}
                  </span>
                </div>
              </td>
              {cols.map((i) => {
                const aVal = awayQS?.[i] ?? null;
                const hVal = homeQS?.[i] ?? null;
                const isHigh = aVal != null && hVal != null && aVal > hVal;
                return (
                  <td
                    key={i}
                    className={`py-2.5 text-center text-xs tabular-nums ${
                      isHigh ? "font-semibold text-text-primary" : "text-text-secondary"
                    }`}
                  >
                    {aVal ?? "-"}
                  </td>
                );
              })}
              <td className={`py-2.5 text-center text-xs font-semibold tabular-nums ${awayWon ? "text-text-primary" : "text-text-secondary"}`}>
                {awayTotal}
              </td>
            </tr>

            {/* Home Team (Second Row) */}
            <tr>
              <td className="py-2.5 text-left">
                <div className="flex items-center gap-2">
                  <TeamLogo abbr={homeAbbr} name={homeName} size={20} />
                  <span className={`text-xs font-semibold ${homeWon ? "text-text-primary" : "text-text-secondary"}`}>
                    {teamFull(homeAbbr, homeName)}
                  </span>
                </div>
              </td>
              {cols.map((i) => {
                const aVal = awayQS?.[i] ?? null;
                const hVal = homeQS?.[i] ?? null;
                const isHigh = hVal != null && aVal != null && hVal > aVal;
                return (
                  <td
                    key={i}
                    className={`py-2.5 text-center text-xs tabular-nums ${
                      isHigh ? "font-semibold text-text-primary" : "text-text-secondary"
                    }`}
                  >
                    {hVal ?? "-"}
                  </td>
                );
              })}
              <td className={`py-2.5 text-center text-xs font-semibold tabular-nums ${homeWon ? "text-text-primary" : "text-text-secondary"}`}>
                {homeTotal}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
