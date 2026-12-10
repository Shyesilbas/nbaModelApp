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

const pct = (v: number | undefined) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);

/** Realised rate with the rate expected from the historical margin error next to it. */
function RateCell({ value, expected }: { value: number; expected?: number }) {
  return (
    <td className="px-2 py-2.5 text-right tabular-nums sm:px-4">
      <span className="font-semibold text-text-primary">{pct(value)}</span>
      {expected != null && <span className="ml-1.5 text-xs text-text-tertiary">{pct(expected)}</span>}
    </td>
  );
}

/**
 * Score margin tracking by predicted-margin band: does the favourite win as often as the margin says, and
 * does the model's own handicap line hold. The score-margin counterpart of the win calibration table.
 */
export default function MarginBands({ tracking }: { tracking: MarginTracking }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const rows = [...tracking.bands, { ...tracking.all, label: tr ? "Tümü" : "All" }];
  const ci = tracking.within_3_vs_last10;
  const ciText = ci
    ? `${ci.mean_diff > 0 ? "+" : ""}${(ci.mean_diff * 100).toFixed(1)} [${(ci.ci_low * 100).toFixed(1)}, ${(ci.ci_high * 100).toFixed(1)}]`
    : null;
  const ciVerdict = ci
    ? ci.ci_low > 0
      ? tr ? "model daha sık yakın" : "the model lands close more often"
      : ci.ci_high < 0
        ? tr ? "son-10 daha sık yakın" : "the last-10 rule lands close more often"
        : tr ? "fark belirsiz" : "no clear difference"
    : null;

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">{tr ? "Skor farkı takibi" : "Score margin tracking"}</h2>
        <p className="mt-0.5 max-w-3xl text-xs text-text-secondary">
          {tr
            ? "Favori, skor tahmininde önde olan taraftır. Handikap, tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir); favori bu farkın altında kazanır ya da kaybederse tutar. İkisi birden: favori kazandı ve handikap tuttu. Gri sayılar, hatalar geçmiş sezonlardaki gibiyse beklenen oranlardır."
            : "The favourite is the side ahead in the score projection. The handicap is the predicted margin's whole part + 0.5, given to the underdog (113-111 gives the underdog +2.5); it holds when the favourite wins by less or loses. Both: the favourite won and the handicap held. Grey figures are the rates expected if errors behave as in past seasons."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-border bg-background-secondary text-xs font-semibold text-text-secondary">
            <tr>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 sm:px-4">{tr ? "Tahmin edilen fark" : "Predicted margin"}</th>
              <th scope="col" className="px-2 py-2.5 text-right sm:px-4">{tr ? "Maç" : "Games"}</th>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{tr ? "Ort. tahmin / gerçek" : "Avg predicted / actual"}</th>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{tr ? "Favori kazandı" : "Favourite won"}</th>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{tr ? "Handikap tuttu" : "Handicap held"}</th>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{tr ? "İkisi birden" : "Both"}</th>
              <th scope="col" className="whitespace-nowrap px-2 py-2.5 text-right sm:px-4">{tr ? "±3 içinde (son-10)" : "Within 3 (last-10)"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {rows.map((b, i) => {
              const isAll = i === rows.length - 1;
              return (
                <tr key={b.label} className={`transition-colors hover:bg-background-tertiary ${isAll ? "bg-background-secondary" : ""}`}>
                  <td className={`whitespace-nowrap px-2 py-2.5 tabular-nums text-text-primary sm:px-4 ${isAll ? "font-semibold" : "font-medium"}`}>
                    {isAll ? b.label : `${b.label} ${tr ? "sayı" : "pts"}`}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-text-secondary sm:px-4">{b.games}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-text-secondary sm:px-4">
                    {b.mean_predicted.toFixed(1)} / {b.mean_actual > 0 ? "+" : ""}{b.mean_actual.toFixed(1)}
                  </td>
                  <RateCell value={b.favorite_won} expected={b.expected_favorite_won} />
                  <RateCell value={b.line_held} expected={b.expected_line_held} />
                  <RateCell value={b.both} expected={b.expected_both} />
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums sm:px-4">
                    <span className="font-semibold text-text-primary">{pct(b.within_3)}</span>
                    <span className="ml-1.5 text-xs text-text-tertiary">{pct(b.base_within_3)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border bg-background-secondary px-4 py-2.5 text-xs tabular-nums text-text-secondary">
        {tr
          ? `Handikap modelin kendi tahmininden geldiği için sapmasız bir modelde %50 civarında tutar; belirgin sapma modelin o banttaki farkları abarttığını ya da küçümsediğini gösterir.${ciText ? ` ±3 içinde kalma, model eksi son-10: ${ciText} puan, ${ciVerdict}.` : ""}`
          : `The handicap comes from the model's own projection, so an unbiased model holds it about 50% of the time; a clear gap means the model over- or understates margins in that band.${ciText ? ` Landing within 3, model minus last-10: ${ciText} points, ${ciVerdict}.` : ""}`}
      </p>
    </Card>
  );
}
