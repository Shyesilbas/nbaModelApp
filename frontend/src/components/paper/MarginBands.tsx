import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { BootstrapCi } from "./PaperBaselines";

export interface MarginCell {
  label?: string;
  games: number;
  mean_predicted: number;
  mean_actual: number;
  favorite_won: number;
  line_held: number;
  both: number;
  within_3: number;
  within_6: number;
  base_within_3?: number;
  base_within_6?: number;
  expected_favorite_won?: number;
  expected_line_held?: number;
  expected_both?: number;
}

export interface MarginTracking {
  bands: (MarginCell & { label: string })[];
  all: MarginCell;
  sigma?: number | null;
  within_3_vs_last10?: (BootstrapCi & { p_model_better?: number }) | null;
  within_6_vs_last10?: (BootstrapCi & { p_model_better?: number }) | null;
}

const pct = (v: number | undefined) => (v == null ? "–" : `${(v * 100).toFixed(0)}%`);

type Lean = "over" | "under" | "normal";

/**
 * An unbiased margin keeps the handicap about half the time. Outside two standard errors of 50% the
 * band leans one way: held too often means the margins run too large, too rarely means too small.
 */
function leanOf(c: MarginCell): Lean {
  const se = Math.sqrt(0.25 / Math.max(c.games, 1));
  if (c.line_held - 0.5 > 2 * se) return "over";
  if (0.5 - c.line_held > 2 * se) return "under";
  return "normal";
}

function Rate({ value, expected, tr }: { value: number; expected?: number; tr: boolean }) {
  return (
    <td className="px-2 py-2.5 text-right tabular-nums sm:px-4">
      <span className="block font-semibold text-text-primary">{pct(value)}</span>
      {expected != null && (
        <span className="block whitespace-nowrap text-xs text-text-tertiary">
          {tr ? "beklenen" : "expected"} {pct(expected)}
        </span>
      )}
    </td>
  );
}

/**
 * Score margin tracking by forecast-margin band, in plain words: did the team the model put ahead win,
 * did the winner stay within the forecast margin, and both at once.
 */
export default function MarginBands({ tracking }: { tracking: MarginTracking }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const rows = [...tracking.bands, { ...tracking.all, label: "" }];
  const all = tracking.all;
  const ci = tracking.within_3_vs_last10;
  const closer = ci ? (ci.ci_low > 0 ? "model" : ci.ci_high < 0 ? "base" : "tie") : null;

  const leanText: Record<Lean, string> = tr
    ? { over: "farkı abartıyor", under: "farkı küçük tahmin ediyor", normal: "normal aralıkta" }
    : { over: "overstates the margin", under: "understates the margin", normal: "within normal range" };
  const leanTone: Record<Lean, string> = {
    over: "text-status-warning-text",
    under: "text-status-warning-text",
    normal: "text-text-tertiary",
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">{tr ? "Skor farkı ne kadar tuttu?" : "How did the margin forecast do?"}</h2>
        <p className="mt-0.5 max-w-3xl text-xs text-text-secondary">
          {tr
            ? "Maçlar, modelin öngördüğü sayı farkına göre gruplandı. Örnek: model DEN 113 - GSW 111 dediyse fark 2 sayıdır ve maç \"0-3 sayı\" satırına girer. DEN önde gösterilen, GSW geride gösterilen takımdır."
            : "Games are grouped by the points margin the model forecast. Example: if the model said DEN 113 - GSW 111, the margin is 2 points and the game goes in the \"0-3 pts\" row. DEN is the team shown ahead, GSW the team shown behind."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-border bg-background-secondary text-xs font-semibold text-text-secondary">
            <tr>
              <th scope="col" className="px-2 py-2.5 sm:px-4">{tr ? "Öngörülen fark" : "Forecast margin"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Maç" : "Games"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Ort. fark: tahmin / gerçek" : "Avg margin: forecast / actual"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Önde gösterilen kazandı" : "Team shown ahead won"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Fark aşılmadı" : "Margin not exceeded"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Kazanan ve fark doğru" : "Winner and margin right"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {rows.map((b, i) => {
              const isAll = i === rows.length - 1;
              const lean = leanOf(b);
              return (
                <tr key={isAll ? "all" : b.label} className={`transition-colors hover:bg-background-tertiary ${isAll ? "bg-background-secondary" : ""}`}>
                  <td className={`whitespace-nowrap px-2 py-2.5 tabular-nums text-text-primary sm:px-4 ${isAll ? "font-semibold" : "font-medium"}`}>
                    {isAll ? (tr ? "Tüm maçlar" : "All games") : `${b.label} ${tr ? "sayı" : "pts"}`}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-text-secondary sm:px-4">{b.games}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-text-secondary sm:px-4">
                    {b.mean_predicted.toFixed(1)} / {b.mean_actual.toFixed(1)}
                  </td>
                  <Rate value={b.favorite_won} expected={b.expected_favorite_won} tr={tr} />
                  <td className="px-2 py-2.5 text-right tabular-nums sm:px-4">
                    <span className="block font-semibold text-text-primary">{pct(b.line_held)}</span>
                    <span className={`block whitespace-nowrap text-xs ${leanTone[lean]}`}>{leanText[lean]}</span>
                  </td>
                  <Rate value={b.both} expected={b.expected_both} tr={tr} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="space-y-2 border-t border-border bg-background-secondary px-4 py-3 text-xs text-text-secondary">
        <p className="font-semibold text-text-primary">{tr ? "Nasıl okunur" : "How to read it"}</p>
        <ul className="list-disc space-y-1.5 pl-4">
          <li>
            {tr
              ? "Ort. fark: önde gösterilen takımın ortalama kaç sayı farkla kazanacağı söylendi, kaç farkla kazandı. Negatif gerçek değer, ortalamada kaybettiği anlamına gelir."
              : "Avg margin: how many points the team shown ahead was forecast to win by, and how many it won by. A negative actual value means it lost on average."}
          </li>
          <li>
            {tr
              ? "Önde gösterilen kazandı: DEN maçı kazandı mı. Altındaki \"beklenen\", modelin geçmiş sezonlardaki isabetine göre olması gereken oran. İkisi yakınsa model büyük ve küçük farkları doğru ayırıyor."
              : "Team shown ahead won: did DEN win. The \"expected\" figure is the rate the model's past seasons say it should be. If the two are close, the model separates big and small margins well."}
          </li>
          <li>
            {tr
              ? "Fark aşılmadı: GSW'ye +2.5 verilir. DEN en fazla 2 farkla kazanırsa ya da kaybederse tutar. Model farkı doğru ölçüyorsa bu oran %50 civarındadır; belirgin yüksekse model farkı abartıyor, belirgin düşükse küçük tahmin ediyor. Altındaki not bunu söyler."
              : "Margin not exceeded: GSW gets +2.5. It holds if DEN wins by 2 or less, or loses. If the model sizes margins right this is about 50%; clearly higher means it overstates the margin, clearly lower that it understates it. The note below says which."}
          </li>
          <li>
            {tr
              ? "Kazanan ve fark doğru: DEN kazandı ve fark aşılmadı, yani DEN 1 ya da 2 farkla kazandı. Küçük fark öngörülen maçlarda bu aralık dar olduğu için oran doğal olarak düşüktür."
              : "Winner and margin right: DEN won and the margin was not exceeded, so DEN won by 1 or 2. In games with a small forecast margin this window is narrow, so the rate is naturally low."}
          </li>
          {ci && (
            <li>
              {tr
                ? `Gerçek farkın tahmine 3 sayıdan yakın düştüğü maçlar: model ${pct(all.within_3)}, son 10 maç ortalamasına bakan basit kural ${pct(all.base_within_3)}. ${closer === "model" ? "Model anlamlı olarak daha sık yakın." : closer === "base" ? "Basit kural anlamlı olarak daha sık yakın." : "Fark henüz anlamlı değil."}`
                : `Actual margin within 3 points of the forecast: ${pct(all.within_3)} of games for the model, ${pct(all.base_within_3)} for a simple last-10 average rule. ${closer === "model" ? "The model is clearly closer more often." : closer === "base" ? "The simple rule is clearly closer more often." : "The gap is not clear yet."}`}
            </li>
          )}
        </ul>
      </div>
    </Card>
  );
}
