import { useLanguage } from "../../context/useLanguage";

/** Points per quarter for both teams; the quarter's winner in the primary text color. */
export function QuarterScores({
  away,
  home,
  awayScores,
  homeScores,
}: {
  /** Team nicknames. */
  away: string;
  home: string;
  awayScores: number[];
  homeScores: number[];
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const awayTotal = awayScores.reduce((sum, n) => sum + n, 0);
  const homeTotal = homeScores.reduce((sum, n) => sum + n, 0);
  const row = (name: string, own: number[], other: number[], total: number, otherTotal: number) => (
    <tr>
      <th scope="row" className="py-1.5 pr-3 text-left text-sm font-semibold text-text-primary">
        {name}
      </th>
      {own.map((points, i) => (
        <td
          key={i}
          className={`py-1.5 pl-2 text-right text-sm ${points > (other[i] ?? -1) ? "font-semibold text-text-primary" : "text-text-secondary"}`}
        >
          {points}
        </td>
      ))}
      <td
        className={`py-1.5 pl-3 text-right text-sm font-bold ${total >= otherTotal ? "text-text-primary" : "text-text-secondary"}`}
      >
        {total}
      </td>
    </tr>
  );
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-text-primary">{tr ? "Çeyrekler" : "By quarter"}</h2>
      <table className="w-full tabular-nums">
        <thead>
          <tr className="text-xs text-text-secondary">
            <th scope="col">
              <span className="sr-only">{tr ? "Takım" : "Team"}</span>
            </th>
            {awayScores.map((_, i) => (
              <th key={i} scope="col" className="pl-2 text-right font-medium">
                {i < 4 ? i + 1 : `${tr ? "UZ" : "OT"}${i > 4 ? i - 3 : ""}`}
              </th>
            ))}
            <th scope="col" className="pl-3 text-right font-semibold text-text-primary">
              {tr ? "Top" : "T"}
            </th>
          </tr>
        </thead>
        <tbody>
          {row(away, awayScores, homeScores, awayTotal, homeTotal)}
          {row(home, homeScores, awayScores, homeTotal, awayTotal)}
        </tbody>
      </table>
    </section>
  );
}
