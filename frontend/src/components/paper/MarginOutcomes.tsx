import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { dayLabel } from "../../lib/dates";
import { getTeamShortName } from "../../lib/nbaTeams";
import { handicapOf, type MarginGame } from "./handicap";

type OutcomeGame = MarginGame & { game_id: string; game_date: string; status: string; valid: boolean };
type Outcome = "more" | "less" | "lost";

const EXAMPLES = 5;
const TONE: Record<Outcome, string> = {
  more: "text-status-success-text",
  less: "text-accent-blue",
  lost: "text-status-error-text",
};

const team = (abbr: string) => getTeamShortName(abbr, abbr);

/**
 * The team the score model picked, in one of three outcomes: won by more than forecast, won by less, lost.
 * The first is the favourite covering its minus handicap; the other two are the underdog covering its plus.
 */
export default function MarginOutcomes({ games }: { games: OutcomeGame[] }) {
  const { language } = useLanguage();
  const tr = language === "tr";

  const rows = games.flatMap((g) => {
    const h = g.valid && g.status === "final" ? handicapOf(g) : null;
    if (!h || h.favMargin == null) return [];
    const outcome: Outcome = h.favMargin < 0 ? "lost" : h.held ? "less" : "more";
    return [{ id: g.game_id, date: g.game_date, fav: h.fav, dog: h.dog, said: Math.abs(g.predicted_margin ?? 0), real: h.favMargin, outcome }];
  });
  if (!rows.length) return null;

  const outcomes: { key: Outcome; title: string; example: string; handicap: string }[] = tr
    ? [
        { key: "more", title: "Kazandı, fark modelin dediğini geçti", example: "Örnek: model 5 fark dedi, takım 9 farkla kazandı.", handicap: "Eksi handikap (-5.5) tuttu" },
        { key: "less", title: "Kazandı ama fark modelin dediğini geçmedi", example: "Örnek: model 5 fark dedi, takım 2 farkla kazandı.", handicap: "Rakibin artı handikapı (+5.5) tuttu" },
        { key: "lost", title: "Kaybetti", example: "Örnek: model 5 fark dedi, takım maçı kaybetti.", handicap: "Rakibin artı handikapı (+5.5) tuttu" },
      ]
    : [
        { key: "more", title: "Won, by more than the model said", example: "Example: the model said 5, the team won by 9.", handicap: "Its minus handicap (-5.5) covered" },
        { key: "less", title: "Won, but not by more than the model said", example: "Example: the model said 5, the team won by 2.", handicap: "The opponent's plus handicap (+5.5) covered" },
        { key: "lost", title: "Lost", example: "Example: the model said 5, the team lost.", handicap: "The opponent's plus handicap (+5.5) covered" },
      ];

  const said = (fav: string, pts: number) =>
    tr ? `Model: ${team(fav)} ${pts.toFixed(1)} farkla kazanır` : `Model: ${team(fav)} by ${pts.toFixed(1)}`;
  const real = (r: (typeof rows)[number]) => {
    const winner = team(r.real >= 0 ? r.fav : r.dog);
    return tr ? `Sonuç: ${winner} ${Math.abs(r.real)} farkla kazandı` : `Result: ${winner} by ${Math.abs(r.real)}`;
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">
          {tr ? "Modelin kazanır dediği takım ne yaptı?" : "What did the team the model picked do?"}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          {tr
            ? `Skor tahmininde önde gösterilen takım, biten ${rows.length} maçta:`
            : `The team ahead in the score forecast, over ${rows.length} finished games:`}
        </p>
      </div>
      <ul className="divide-y divide-border-light border-t border-border-light">
        {outcomes.map((o) => {
          const n = rows.filter((r) => r.outcome === o.key).length;
          const share = Math.round((n / rows.length) * 100);
          return (
            <li key={o.key} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-primary">{o.title}</p>
                <p className="mt-0.5 text-sm text-text-secondary">{o.example}</p>
                <p className="mt-0.5 text-sm text-text-tertiary">{o.handicap}</p>
              </div>
              <p className="shrink-0 text-right tabular-nums">
                <span className={`block text-xl font-semibold ${TONE[o.key]}`}>{tr ? `%${share}` : `${share}%`}</span>
                <span className="block text-xs text-text-tertiary">{tr ? `${n} maç` : `${n} games`}</span>
              </p>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border-light px-4 py-3">
        <h3 className="text-sm font-semibold text-text-primary">{tr ? "Son maçlar" : "Latest games"}</h3>
        <ul className="mt-1 divide-y divide-border-light">
          {rows.slice(0, EXAMPLES).map((r) => (
            <li key={r.id} className="py-2 text-sm sm:flex sm:items-baseline sm:gap-4">
              <span className="block text-xs tabular-nums text-text-tertiary sm:w-16 sm:shrink-0">{dayLabel(r.date, tr)}</span>
              <span className="block tabular-nums text-text-secondary sm:flex-1">{said(r.fav, r.said)}</span>
              <span className={`block tabular-nums sm:flex-1 ${TONE[r.outcome]}`}>{real(r)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
